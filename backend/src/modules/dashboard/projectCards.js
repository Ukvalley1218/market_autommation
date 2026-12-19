import { Employee } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { PENDING_STATUSES, Task } from '../tasks/task.model.js';
import { healthOf, plannedProgress, progressOf } from './metrics.js';

/** Projects with progress (from leaves, without recurring work), open and overdue tasks (from cards), health and team. */
export async function projectCards(filter, { now, today }, { sort = 'expectedCompletionDate', skip = 0, limit = 0 }) {
  const projects = await Project.find(filter).sort(`${sort} _id`).skip(skip).limit(limit).select('-stages -workstreams -allocations').populate('client', 'companyName').populate('projectManager', 'name').populate('pod', 'name').lean();
  const rows = await Task.aggregate([
    { $match: { project: { $in: projects.map((p) => p._id) } } },
    {
      $group: {
        _id: { project: '$project', status: '$status' },
        leaves: { $sum: { $cond: [{ $and: ['$isLeaf', { $ne: ['$kind', 'recurring'] }] }, 1, 0] } }, cards: { $sum: { $cond: ['$isCard', 1, 0] } },
        overdue: { $sum: { $cond: [{ $and: ['$isCard', { $in: ['$status', PENDING_STATUSES] }, { $lt: ['$dueDate', today] }] }, 1, 0] } },
        people: { $addToSet: '$assignee' },
      },
    },
  ]);
  const staff = new Map((await Employee.find({ _id: { $in: rows.flatMap((r) => r.people) } }).select('name').lean()).map((e) => [String(e._id), e.name]));
  return projects.map((p) => {
    const mine = rows.filter((r) => r._id.project.equals(p._id));
    const progress = progressOf(Object.fromEntries(mine.map((r) => [r._id.status, r.leaves])));
    const cards = Object.fromEntries(mine.map((r) => [r._id.status, r.cards]));
    const overdue = mine.reduce((a, r) => a + r.overdue, 0);
    const pending = PENDING_STATUSES.reduce((a, s) => a + (cards[s] ?? 0), 0);
    const planned = plannedProgress(p, now);
    return {
      id: p._id, code: p.code, name: p.name, client: p.client?.companyName, clientId: p.client?._id, manager: p.projectManager?.name, pod: p.pod?.name, podId: p.pod?._id,
      status: p.status, priority: p.priority, stage: p.currentStage, startDate: p.startDate, dueDate: p.expectedCompletionDate,
      ...progress, pending, overdue, planned, ready: cards.ready ?? 0, inReview: cards.submitted ?? 0,
      team: [...new Set(mine.flatMap((r) => r.people.map(String)))].map((id) => staff.get(id)).filter(Boolean).sort(),
      health: healthOf({ ...p, pending, overdue, planned, completion: progress.completion }, today),
    };
  });
}
