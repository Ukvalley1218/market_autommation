import { Employee, Holiday, Organization } from '../modules/organization/organization.models.js';
import { Project } from '../modules/projects/project.model.js';
import { Task } from '../modules/tasks/task.model.js';
import { dayKey, startOfDay } from '../utils/time.js';

/**
 * Record-level access: turns a permission scope into the filter each kind of record must match.
 * `task` is work to do, `review` is work to check, `anyTask` is either.
 */
export async function accessFor({ user, scope }) {
  const base = { organization: user.organization };
  const same = (filter) => ({ project: filter, task: filter, review: filter, anyTask: filter, employee: filter, client: filter, meeting: filter });
  if (scope === 'organization') return same(base);
  const me = user.employee;
  if (!me || !scope) return same({ ...base, _id: null });

  const build = async (project, employee, own) => {
    const projects = await Project.find(project).select('client').lean();
    const ids = projects.map((p) => p._id);
    const clients = { $or: [{ _id: { $in: projects.map((p) => p.client) } }, { projectManager: me._id }] };
    const inProjects = { ...base, project: { $in: ids } };
    return {
      project, employee, client: { ...base, ...clients }, meeting: { ...base, $or: [{ project: { $in: ids } }, { participants: me._id }, { organizer: me._id }] },
      ...(own ?? { task: inProjects, review: inProjects, anyTask: inProjects }),
    };
  };
  if (scope === 'projects') return build({ ...base, projectManager: me._id }, { ...base, pod: me.pod ?? null });
  if (scope === 'pod') return build({ ...base, pod: me.pod ?? null }, { ...base, pod: me.pod ?? null });

  const people = scope === 'department' ? { ...base, department: me.department ?? null } : { ...base, _id: me._id };
  const ids = scope === 'department' ? await Employee.distinct('_id', people) : [me._id];
  const anyTask = { ...base, $or: [{ assignee: { $in: ids } }, { checker: { $in: ids } }] };
  const projects = await Task.distinct('project', anyTask);
  return build({ ...base, _id: { $in: projects } }, people, { task: { ...base, assignee: { $in: ids } }, review: { ...base, checker: { $in: ids } }, anyTask });
}

/** Access for a permission other than the one guarding the route. */
export const accessWith = (req, permission) => accessFor({ user: req.user, scope: req.permissions[permission] });

/** Today, the working week and the holidays of an organisation. */
export async function orgClock(organizationId) {
  const [org, holidays] = await Promise.all([Organization.findById(organizationId).lean(), Holiday.find({ organization: organizationId }).lean()]);
  const now = new Date();
  const todayKey = dayKey(now, org.timeZone);
  return { org, now, todayKey, today: startOfDay(todayKey, org.timeZone), calendar: { workingDays: org.workingDays, holidays: new Set(holidays.map((h) => h.date)) } };
}
