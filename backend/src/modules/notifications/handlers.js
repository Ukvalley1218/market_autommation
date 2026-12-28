import { onEvent } from '../../services/events.js';
import { Position } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { Task } from '../tasks/task.model.js';
import { User } from '../users/user.model.js';
import { notify, usersOf } from './notify.js';

/** Users who hold a seat with one of these roles, such as OD or FND. */
export async function usersWithRole(organization, keys) {
  const seats = await Position.find({ organization, holder: { $ne: null } }).populate('designation', 'key').lean();
  return usersOf(seats.filter((s) => keys.includes(s.designation?.key)).map((s) => s.holder));
}

const same = (a, b) => String(a) === String(b);

/** Event -> who to tell and what to say. The person who caused an event is never told about it. */
onEvent(async (event) => {
  const { type, organization, project: projectId, task: taskId, actor, reason } = event;
  const send = (users, category, title, body, link) => notify({ organization, users: users.filter((u) => !same(u, actor)), category, title, body, link, dedupeKey: event.id });
  if (type === 'task.progress' || type === 'task.edited') return undefined;
  const project = projectId && (await Project.findById(projectId).select('name projectManager client').lean());
  const manager = project ? await usersOf([project.projectManager]) : [];

  if (taskId && type.startsWith('task.')) {
    const task = await Task.findById(taskId).lean();
    if (!task) return undefined;
    const link = `/tasks/${taskId}`;
    const [doer, checker] = await Promise.all([usersOf([task.assignee]), usersOf([task.checker])]);
    const where = project.name;
    switch (type) {
      case 'task.assign': return send(doer, 'assignments', `New task: ${task.title}`, where, link);
      case 'task.reassign': return send(event.details.previous.assignee?.equals?.(task.assignee) ? checker : doer, 'assignments', `A task was passed to you: ${task.title}`, reason ?? where, link);
      case 'task.submit': return send(checker, 'reviews', `Ready for your review: ${task.title}`, where, link);
      case 'task.approve': return send([...doer, ...manager], 'reviews', `Approved: ${task.title}`, where, link);
      case 'task.request_changes': return send(doer, 'reviews', `Changes requested: ${task.title}`, reason, link);
      case 'task.take_back': return send(doer, 'assignments', `Taken back: ${task.title}`, where, link);
      case 'task.bring_back': return send(event.to === 'assigned' ? doer : task.watchers ?? [], 'assignments', `Brought back: ${task.title}`, where, link);
      case 'task.reopen': return send([...doer, ...checker], 'assignments', `Reopened: ${task.title}`, reason, link);
      case 'task.comment': {
        const mentioned = event.mentions ?? [];
        await send(mentioned, 'comments', `You were mentioned on ${task.title}`, event.text.slice(0, 200), link);
        return send([...doer, ...checker, ...(task.watchers ?? [])].filter((u) => !mentioned.some((m) => same(m, u))), 'comments', `New comment on ${task.title}`, event.text.slice(0, 200), link);
      }
      default: return send(task.watchers ?? [], 'assignments', `${task.title} was updated`, where, link);
    }
  }
  if (type === 'dependency.completed') return send(manager, 'projects', `${event.tasks.length} ${event.tasks.length === 1 ? 'task is' : 'tasks are'} ready to assign`, project.name, `/projects/${projectId}`);
  if (type === 'stage.completed') return send([...manager, ...(await usersWithRole(organization, ['OD']))], 'projects', `Stage finished: ${event.stage.title}`, event.awaitsSignOff ? `${project.name} needs your sign-off to continue` : project.name, `/projects/${projectId}`);
  if (type === 'project.created') return send(manager, 'projects', `New project: ${project.name}`, 'The first tasks are ready to assign', `/projects/${projectId}`);
  if (type === 'client.handed_over') return send(await usersOf([event.projectManager]), 'projects', `Client handed over to you: ${event.client.name}`, 'Open it to acknowledge', `/clients/${event.client.id}`);
  if (type === 'approval.requested' || type === 'approval.decided') return send([...manager, ...(event.users ?? [])], 'approvals', event.title, project.name, '/approvals');
  if (type === 'meeting.scheduled') return send(await usersOf(event.participants), 'meetings', event.title, event.body, '/meetings');
  if (type === 'leave.requested') return send(await User.find({ organization, status: 'active' }).populate('roles').lean().then((all) => all.filter((u) => u.roles.some((r) => r.grantsAll || ['hr_executive'].includes(r.key))).map((u) => u._id)), 'projects', event.title, event.body, '/availability');
  if (type === 'leave.decided') return send(await usersOf([event.employee]), 'projects', event.title, event.body, '/availability');
  return undefined;
});
