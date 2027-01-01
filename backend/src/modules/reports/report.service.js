import { workload } from '../workload/workload.service.js';
import { percent } from '../dashboard/metrics.js';
import { projectCards } from '../dashboard/projectCards.js';
import { Position } from '../organization/organization.models.js';
import { PENDING_STATUSES, Submission, Task, TaskEvent } from '../tasks/task.model.js';

const col = (key, label, type = 'text') => ({ key, label, type });
const hours = (ms) => (ms == null ? null : Math.round(ms / 360_000) / 10);
const average = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** Tasks in scope that match the chosen filters. */
const cardFilter = ({ access, filters }) => ({ $and: [access.task, { isCard: true }, ...['project', 'assignee', 'workstream', 'status'].filter((k) => filters[k]).map((k) => ({ [k]: filters[k] })), filters.projectIds ? { project: { $in: filters.projectIds } } : {}] });
const within = (field, { from, to }) => ({ [field]: { ...(from && { $gte: from }), ...(to && { $lt: to }), ...(!from && !to && { $ne: null }) } });
const projectsIn = ({ access, filters, clock }) => projectCards({ $and: [access.project, filters.project ? { _id: filters.project } : {}, filters.projectIds ? { _id: { $in: filters.projectIds } } : {}, { status: { $nin: ['archived', 'cancelled'] } }] }, clock, {});

const taskColumns = [col('code', 'Code'), col('title', 'Task'), col('project', 'Project'), col('workstream', 'Workstream'), col('assignee', 'Assigned to'), col('status', 'Status', 'status'), col('dueDate', 'Due', 'date')];
async function taskRows(filter, extra = () => ({}), sort = 'dueDate') {
  const rows = await Task.find(filter).sort(sort).limit(5000).populate('project', 'name').populate('assignee checker', 'name').lean();
  return rows.map((t) => ({ link: `/tasks/${t._id}`, code: t.code, title: t.title, project: t.project?.name, workstream: t.workstream, assignee: t.assignee?.name, checker: t.checker?.name, status: t.status, dueDate: t.dueDate, reason: t.reason, ...extra(t) }));
}

async function reviews(ctx) {
  const tasks = await Task.find(cardFilter(ctx)).distinct('_id');
  return Submission.find({ task: { $in: tasks }, decision: { $ne: null }, ...within('decidedAt', ctx.filters) }).populate('decidedBy submittedBy', 'name').lean();
}
const groupBy = (rows, key) => [...Map.groupBy(rows, key)];

/** Every report returns { columns, rows, chart?, note }. The note states how its figures are worked out (BR-030). */
export const REPORTS = {
  projects: {
    title: 'Project progress', group: 'Projects', run: async (ctx) => ({
      note: 'Completion counts finished activities. Cleared also counts skipped ones. Planned is the share of the schedule that has passed.',
      columns: [col('name', 'Project'), col('client', 'Client'), col('manager', 'Project manager'), /* PODS OFF: col('pod', 'Pod'), */ col('status', 'Status', 'status'), col('health', 'Health', 'status'), col('completion', 'Completion', 'percent'), col('clearance', 'Cleared', 'percent'), col('planned', 'Planned', 'percent'), col('overdue', 'Overdue', 'number'), col('dueDate', 'Due', 'date')],
      rows: (await projectsIn(ctx)).map((p) => ({ ...p, link: `/projects/${p.id}`, team: undefined, stage: undefined })), chart: { label: 'name', value: 'completion', title: 'Completion', unit: '%' },
    }),
  },
  clients: {
    title: 'Client delivery', group: 'Projects', run: async (ctx) => {
      const rows = groupBy(await projectsIn(ctx), (p) => p.client).map(([client, list]) => ({ client, link: `/clients/${list[0].clientId}`, projects: list.length, active: list.filter((p) => p.status !== 'completed').length, completed: list.filter((p) => p.status === 'completed').length, completion: percent(list.reduce((a, p) => a + p.completed, 0), list.reduce((a, p) => a + p.total, 0)), overdue: list.reduce((a, p) => a + p.overdue, 0) }));
      return { note: 'Completion combines the activities of all projects of a client.', columns: [col('client', 'Client'), col('projects', 'Projects', 'number'), col('active', 'Open', 'number'), col('completed', 'Completed', 'number'), col('completion', 'Completion', 'percent'), col('overdue', 'Overdue tasks', 'number')], rows, chart: { label: 'client', value: 'completion', title: 'Completion', unit: '%' } };
    },
  },
  // PODS OFF: restore this report when pods are enabled.
  // pods: {
  //   title: 'Pod performance', group: 'People', run: async (ctx) => {
  //     const [projects, load] = await Promise.all([projectsIn(ctx), workload(ctx.access.employee, ctx.clock)]);
  //     const rows = groupBy(projects, (p) => p.pod).map(([pod, list]) => { const people = load.people.filter((x) => x.pod === pod && x.capacity); const sum = (k) => people.reduce((a, x) => a + x[k], 0); return { pod, projects: list.length, completion: percent(list.reduce((a, p) => a + p.completed, 0), list.reduce((a, p) => a + p.total, 0)), overdue: list.reduce((a, p) => a + p.overdue, 0), utilization: sum('capacity') ? percent(sum('planned'), sum('capacity')) : null }; });
  //     return { note: 'Utilization is estimated effort against capacity for the next 5 working days.', columns: [col('pod', 'Pod'), col('projects', 'Projects', 'number'), col('completion', 'Completion', 'percent'), col('utilization', 'Utilization', 'percent'), col('overdue', 'Overdue tasks', 'number')], rows, chart: { label: 'pod', value: 'completion', title: 'Completion', unit: '%' } };
  //   },
  // },
  employees: {
    title: 'Employee task performance', group: 'People', run: async (ctx) => {
      const [done, decided] = await Promise.all([Task.find({ $and: [cardFilter(ctx), { status: 'completed' }, within('completedAt', ctx.filters)] }).populate('assignee', 'name').lean(), reviews(ctx)]);
      const rows = groupBy(done.filter((t) => t.assignee), (t) => String(t.assignee._id)).map(([id, list]) => {
        const checks = decided.filter((s) => String(s.submittedBy?._id) === id);
        const firstTries = checks.filter((s) => s.number === 1);
        return { name: list[0].assignee.name, link: `/employees/${id}`, completed: list.length, effort: Math.round(list.reduce((a, t) => a + (t.estimatedMinutes ?? 0), 0) / 6) / 10, onTime: percent(list.filter((t) => t.submittedAt ? t.submittedAt <= t.dueDate : t.completedAt <= t.dueDate).length, list.length), firstPass: firstTries.length ? percent(firstTries.filter((s) => s.decision === 'approved').length, firstTries.length) : null };
      }).sort((a, b) => b.effort - a.effort);
      return { note: 'Effort is the sum of estimates, so large and small tasks are not counted alike. First-pass approval is the share approved without changes. Read the three together: there is no single score.', columns: [col('name', 'Employee'), col('effort', 'Effort completed (h)', 'number'), col('completed', 'Tasks completed', 'number'), col('onTime', 'On time', 'percent'), col('firstPass', 'First-pass approval', 'percent')], rows, chart: { label: 'name', value: 'effort', title: 'Effort completed', unit: 'h' } };
    },
  },
  workload: {
    title: 'Workload and capacity', group: 'People', run: async (ctx) => {
      const load = await workload(ctx.access.employee, ctx.clock, 10);
      return { note: `Estimated effort due in the next 10 working days against capacity. ${load.unestimated} tasks have no estimate and are not included.`, columns: [col('name', 'Employee'), col('designation', 'Position'), col('pod', 'Pod'), col('availability', 'Availability', 'status'), col('tasks', 'Tasks', 'number'), col('planned', 'Planned (h)', 'number'), col('capacity', 'Capacity (h)', 'number'), col('utilization', 'Utilization', 'percent')], rows: load.people.map((p) => ({ ...p, days: undefined, link: `/employees/${p.id}`, planned: Math.round(p.planned / 6) / 10, capacity: Math.round(p.capacity / 6) / 10 })).sort((a, b) => (b.utilization ?? -1) - (a.utilization ?? -1)), chart: { label: 'name', value: 'utilization', title: 'Utilization', unit: '%' } };
    },
  },
  hiring: {
    title: 'Hiring requirements', group: 'People', run: async (ctx) => {
      const [load, seats] = await Promise.all([workload(ctx.access.employee, ctx.clock, 10), Position.find({ organization: ctx.organization }).populate('designation pod').populate({ path: 'backupPosition', populate: 'holder' }).lean()]);
      const vacant = seats.filter((s) => !s.holder).map((s) => ({ need: 'Vacant position', role: s.title, pod: s.pod?.name ?? 'Shared', detail: s.backupPosition?.holder ? `Covered by ${s.backupPosition.holder.name}, at ${load.people.find((p) => s.backupPosition.holder._id.equals(p.id))?.utilization ?? 0}%` : 'Nobody covers it' }));
      const over = load.people.filter((p) => p.utilization > 100).map((p) => ({ need: 'Over capacity', role: p.designation, pod: p.pod ?? 'Shared', detail: `${p.name} is at ${p.utilization}%` }));
      return { note: 'Vacant positions, and people with more work than time in the next 10 working days.', columns: [col('need', 'Need'), col('role', 'Position'), col('pod', 'Pod'), col('detail', 'Detail')], rows: [...vacant, ...over] };
    },
  },
  pending: { title: 'Pending tasks', group: 'Tasks', run: async (ctx) => ({ note: 'Every task that is not completed, skipped or deferred.', columns: taskColumns, rows: await taskRows({ $and: [cardFilter(ctx), { status: { $in: PENDING_STATUSES } }] }) }) },
  overdue: { title: 'Overdue tasks', group: 'Tasks', run: async (ctx) => ({ note: 'Pending tasks whose due date has passed, whatever their status.', columns: [...taskColumns, col('late', 'Days late', 'number')], rows: await taskRows({ $and: [cardFilter(ctx), { status: { $in: PENDING_STATUSES }, dueDate: { $lt: ctx.clock.today } }] }, (t) => ({ late: Math.ceil((ctx.clock.today - t.dueDate) / 86_400_000) })) }) },
  blocked: { title: 'Blocked tasks', group: 'Tasks', run: async (ctx) => ({ note: 'Tasks still waiting after their planned start.', columns: taskColumns, rows: await taskRows({ $and: [cardFilter(ctx), { status: 'waiting', plannedStartDate: { $lte: ctx.clock.now } }] }) }) },
  parked: { title: 'Skipped and deferred', group: 'Tasks', run: async (ctx) => ({ note: 'Skipped tasks count as cleared. Deferred tasks still hold back what depends on them.', columns: [...taskColumns, col('reason', 'Reason')], rows: await taskRows({ $and: [cardFilter(ctx), { status: { $in: ['skipped', 'deferred'] } }] }) }) },
  recurring: {
    title: 'Recurring task completion', group: 'Tasks', run: async (ctx) => {
      const tasks = await Task.find({ $and: [cardFilter(ctx), { kind: 'recurring' }, within('dueDate', ctx.filters)] }).populate('project', 'name').lean();
      const rows = groupBy(tasks, (t) => `${t.recurrence.rule}`).map(([, list]) => ({ title: list[0].title, project: list[0].project?.name, total: list.length, done: list.filter((t) => t.status === 'completed').length, rate: percent(list.filter((t) => t.status === 'completed').length, list.length), overdue: list.filter((t) => PENDING_STATUSES.includes(t.status) && t.dueDate < ctx.clock.today).length }));
      return { note: 'Recurring work is counted apart from project completion.', columns: [col('title', 'Task'), col('project', 'Project'), col('total', 'Created', 'number'), col('done', 'Completed', 'number'), col('rate', 'Completion', 'percent'), col('overdue', 'Overdue', 'number')], rows };
    },
  },
  quality: {
    title: 'Quality reviews', group: 'Quality', run: async (ctx) => {
      const rows = groupBy((await reviews(ctx)).filter((s) => s.decidedBy), (s) => String(s.decidedBy._id)).map(([, list]) => ({ checker: list[0].decidedBy.name, reviews: list.length, approved: list.filter((s) => s.decision === 'approved').length, returned: list.filter((s) => s.decision !== 'approved').length, rate: percent(list.filter((s) => s.decision === 'approved').length, list.length), turnaround: hours(average(list.map((s) => s.decidedAt - s.submittedAt))) }));
      return { note: 'Turnaround is the average time from submission to decision, in clock hours.', columns: [col('checker', 'Checker'), col('reviews', 'Decisions', 'number'), col('approved', 'Approved', 'number'), col('returned', 'Returned', 'number'), col('rate', 'Approval rate', 'percent'), col('turnaround', 'Turnaround (h)', 'number')], rows, chart: { label: 'checker', value: 'turnaround', title: 'Average turnaround', unit: 'h' } };
    },
  },
  activity: {
    title: 'Activity history', group: 'Quality', run: async (ctx) => {
      const projects = (await projectsIn(ctx)).map((p) => p.id);
      const events = await TaskEvent.find({ project: { $in: projects }, ...within('at', ctx.filters) }).sort('-at').limit(5000).populate('actor', 'name').populate('project', 'name').populate('task', 'title code').lean();
      return { note: 'The latest 5,000 entries.', columns: [col('at', 'When', 'datetime'), col('who', 'Who'), col('what', 'Action'), col('task', 'Task'), col('project', 'Project'), col('reason', 'Reason')], rows: events.map((e) => ({ at: e.at, who: e.actor?.name ?? 'System', what: e.type.replaceAll('_', ' '), task: e.task?.title, link: e.task && `/tasks/${e.task._id}`, project: e.project?.name, reason: e.reason })) };
    },
  },
};
