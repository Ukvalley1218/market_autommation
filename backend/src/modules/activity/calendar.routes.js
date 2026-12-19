import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { accessWith, orgClock } from '../../services/access.js';
import { badRequest } from '../../utils/errors.js';
import { objectId, ok } from '../../utils/http.js';
import { addDays, dayKey, startOfDay } from '../../utils/time.js';
import { Meeting } from '../meetings/meeting.model.js';
import { Employee, Holiday, Leave } from '../organization/organization.models.js';
import { Project } from '../projects/project.model.js';
import { PENDING_STATUSES, Task } from '../tasks/task.model.js';

/** Deadlines, meetings, milestones, leave and holidays in one list, each limited to what the person may see. */
export const calendarRoutes = Router();
calendarRoutes.get('/', authenticate, requirePermission('tasks.view'), validate({ query: z.object({ from: z.iso.date(), to: z.iso.date(), project: objectId.optional(), employee: objectId.optional(), pod: objectId.optional() }) }), async (req, res) => {
  const { from, to, project, employee, pod } = req.valid.query;
  if (addDays(from, 100) < to) throw badRequest('Choose 100 days or fewer.');
  const { org } = await orgClock(req.user.organization);
  const tz = org.timeZone;
  const range = { $gte: startOfDay(from, tz), $lt: startOfDay(addDays(to, 1), tz) };
  const [tasks, projects, meetings, people] = await Promise.all(['tasks.view', 'projects.view', 'meetings.view', 'availability.view'].map((p) => accessWith(req, p)));
  const projectFilter = { $and: [projects.project, project ? { _id: project } : {}, pod ? { pod } : {}, { status: { $nin: ['archived', 'cancelled'] } }] };
  const inProjects = project || pod ? { project: { $in: await Project.distinct('_id', projectFilter) } } : {};
  const [cards, held, plans, leaves, holidays] = await Promise.all([
    Task.find({ $and: [tasks.anyTask, inProjects, employee ? { $or: [{ assignee: employee }, { checker: employee }] } : {}, { isCard: true, status: { $in: [...PENDING_STATUSES, 'completed'] }, dueDate: range }] }).limit(3000).select('title status dueDate kind assignee').populate('assignee', 'name').lean(),
    req.permissions['meetings.view'] ? Meeting.find({ $and: [meetings.meeting, inProjects, employee ? { $or: [{ participants: employee }, { organizer: employee }] } : {}, { status: { $ne: 'cancelled' }, startsAt: range }] }).limit(1000).lean() : [],
    employee ? [] : Project.find(projectFilter).select('name stages expectedGoLiveDate expectedCompletionDate').lean(),
    req.permissions['availability.view'] ? Leave.find({ employee: { $in: employee ? [employee] : await Employee.distinct('_id', people.employee) }, status: 'approved', from: { $lte: to }, to: { $gte: from } }).populate('employee', 'name').lean() : [],
    Holiday.find({ organization: org._id, date: { $gte: from, $lte: to } }).lean(),
  ]);
  const key = (d) => dayKey(d, tz);
  const inRange = (d) => d && d >= range.$gte && d < range.$lt;
  ok(res, [
    ...cards.map((t) => ({ id: `t${t._id}`, type: t.kind === 'recurring' ? 'recurring' : t.status === 'submitted' ? 'review' : 'task', title: t.title, detail: t.assignee?.name, date: key(t.dueDate), status: t.status, link: `/tasks/${t._id}` })),
    ...held.map((m) => ({ id: `m${m._id}`, type: 'meeting', title: m.title, start: m.startsAt, end: new Date(+m.startsAt + m.durationMinutes * 60_000), link: `/meetings?open=${m._id}` })),
    ...plans.flatMap((p) => [...p.stages.filter((s) => inRange(s.plannedEnd)).map((s) => ({ id: `s${p._id}${s.order}`, type: 'milestone', title: `${p.name}: ${s.title}`, date: key(s.plannedEnd), link: `/projects/${p._id}` })), ...(inRange(p.expectedGoLiveDate) ? [{ id: `g${p._id}`, type: 'go_live', title: `Go-live: ${p.name}`, date: key(p.expectedGoLiveDate), link: `/projects/${p._id}` }] : [])]),
    ...leaves.map((l) => ({ id: `l${l._id}`, type: 'leave', title: `${l.employee?.name} away`, date: l.from < from ? from : l.from, endDate: addDays(l.to, 1) })), ...holidays.map((h) => ({ id: `h${h._id}`, type: 'holiday', title: h.name, date: h.date })),
  ]);
});
