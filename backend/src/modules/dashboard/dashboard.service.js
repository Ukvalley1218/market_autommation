import { accessFor, orgClock } from '../../services/access.js';
import { addDays, dayKey, startOfDay } from '../../utils/time.js';
import { Client } from '../clients/client.model.js';
import { Meeting } from '../meetings/meeting.model.js';
import { Employee, Pod, Position } from '../organization/organization.models.js';
import { Project, RUNNING_STATUSES } from '../projects/project.model.js';
import { PENDING_STATUSES, Task } from '../tasks/task.model.js';
import { workload } from '../workload/workload.service.js';
import { percent, progressOf, trend } from './metrics.js';
import { projectCards } from './projectCards.js';

const TREND_DAYS = 14;

/** One definition per figure, shared by the number on the card and the list behind it, so they cannot disagree. */
const METRICS = {
  totalClients: { entity: 'client', filter: () => ({ status: { $ne: 'archived' } }) },
  activeProjects: { entity: 'project', filter: () => ({ status: { $in: RUNNING_STATUSES } }) },
  completedProjects: { entity: 'project', filter: () => ({ status: 'completed' }) },
  totalEmployees: { entity: 'employee', filter: () => ({ employmentStatus: 'active' }) },
  availableEmployees: { entity: 'employee', filter: () => ({ employmentStatus: 'active', availability: 'available' }) },
  pendingTasks: { entity: 'task', filter: () => ({ isCard: true, status: { $in: PENDING_STATUSES } }) },
  completedTasks: { entity: 'task', filter: () => ({ isCard: true, status: 'completed' }), sort: '-completedAt' },
  overdueTasks: { entity: 'task', filter: ({ today }) => ({ isCard: true, status: { $in: PENDING_STATUSES }, dueDate: { $lt: today } }) },
  // Waiting is normal for future work; it is blocked once it should have started.
  blockedTasks: { entity: 'task', filter: ({ now }) => ({ isCard: true, status: 'waiting', plannedStartDate: { $lte: now } }) },
  pendingReviews: { entity: 'review', filter: () => ({ isCard: true, status: 'submitted' }), sort: 'submittedAt' },
};
export const METRIC_KEYS = Object.keys(METRICS);

const SOURCES = {
  client: { model: Client, sort: 'companyName', view: (c) => ({ id: c._id, title: c.companyName, link: `/clients/${c._id}`, subtitle: c.industry, status: c.status }) },
  project: {
    model: Project, sort: 'expectedCompletionDate', populate: ['client', 'projectManager'],
    view: (p) => ({ id: p._id, title: p.name, link: `/projects/${p._id}`, subtitle: `${p.client?.companyName} · ${p.projectManager?.name}`, status: p.status, date: p.expectedCompletionDate }),
  },
  employee: { model: Employee, sort: 'name', view: (e) => ({ id: e._id, title: e.name, link: `/employees/${e._id}`, subtitle: e.designation, status: e.availability }) },
  task: { model: Task, sort: 'dueDate', populate: ['project', 'assignee'], view: taskView },
  review: { model: Task, sort: 'dueDate', populate: ['project', 'assignee'], view: taskView },
};

function taskView(t) {
  return {
    id: t._id, title: t.title, link: `/tasks/${t._id}`, subtitle: [t.project?.name, t.assignee?.name].filter(Boolean).join(' · '),
    status: t.status, priority: t.priority, date: t.status === 'completed' ? t.completedAt : t.dueDate,
  };
}

const queryFor = (key, access, time) => ({ ...access[METRICS[key].entity], ...METRICS[key].filter(time) });

export async function listRecords(context, key, { page, pageSize }) {
  const [access, time] = await Promise.all([accessFor(context), orgClock(context.user.organization)]);
  const metric = METRICS[key];
  const { model, sort, populate = [], view } = SOURCES[metric.entity];
  const filter = queryFor(key, access, time);
  const [rows, total] = await Promise.all([
    model.find(filter).sort(`${metric.sort ?? sort} _id`).skip((page - 1) * pageSize).limit(pageSize).populate(populate).lean(),
    model.countDocuments(filter),
  ]);
  return { rows: rows.map(view), total };
}

/** Days in the trend window, each with work completed and work that fell due. */
async function taskTrend(access, { org, todayKey, today }) {
  const first = addDays(todayKey, -(TREND_DAYS - 1));
  const from = startOfDay(first, org.timeZone);
  const to = startOfDay(addDays(todayKey, 1), org.timeZone);
  const perDay = (field, extra) => Task.aggregate([
    { $match: { ...access.task, isCard: true, ...extra, [field]: { $gte: from, $lt: to } } },
    { $group: { _id: { $dateToString: { date: `$${field}`, format: '%Y-%m-%d', timezone: org.timeZone } }, n: { $sum: 1 } } },
  ]);
  const weekAgo = startOfDay(addDays(todayKey, -6), org.timeZone);
  const twoWeeksAgo = startOfDay(addDays(todayKey, -13), org.timeZone);
  const completedIn = (gte, lt) => Task.countDocuments({ ...access.task, isCard: true, status: 'completed', completedAt: { $gte: gte, $lt: lt } });
  const [completed, due, thisWeek, lastWeek] = await Promise.all([
    perDay('completedAt', { status: 'completed' }), perDay('dueDate', { status: { $nin: ['skipped', 'deferred'] } }),
    completedIn(weekAgo, to), completedIn(twoWeeksAgo, weekAgo),
  ]);
  const count = (rows, key) => rows.find((r) => r._id === key)?.n ?? 0;
  const days = Array.from({ length: TREND_DAYS }, (_, i) => addDays(first, i)).map((date) => ({ date, completed: count(completed, date), due: count(due, date) }));
  return { days, completedThisWeek: thisWeek, completedLastWeek: lastWeek, change: trend(thisWeek, lastWeek), today };
}

/** The latest completions and submissions, read from the tasks themselves. */
async function recentActivity(access) {
  const recent = (field, filter) => Task.find({ ...filter, isCard: true, [field]: { $ne: null } }).sort({ [field]: -1 }).limit(8).populate('project').populate('assignee').lean();
  const [done, submitted] = await Promise.all([recent('completedAt', access.task), recent('submittedAt', access.task)]);
  const events = (rows, field, type) => rows.map((t) => ({ id: `${t._id}-${type}`, type, at: t[field], who: t.assignee?.name, task: t.title, project: t.project?.name }));
  return [...events(done, 'completedAt', 'completed'), ...events(submitted, 'submittedAt', 'submitted')].sort((a, b) => b.at - a.at).slice(0, 8);
}

async function calendar(access, { org, todayKey }, meetings) {
  const first = `${todayKey.slice(0, 7)}-01`;
  const next = `${addDays(first, 31).slice(0, 7)}-01`;
  const range = { $gte: startOfDay(first, org.timeZone), $lt: startOfDay(next, org.timeZone) };
  const [deadlines, monthMeetings] = await Promise.all([
    Task.aggregate([
      { $match: { ...access.task, isCard: true, status: { $in: PENDING_STATUSES }, dueDate: range } },
      { $group: { _id: { $dateToString: { date: '$dueDate', format: '%Y-%m-%d', timezone: org.timeZone } }, n: { $sum: 1 } } },
    ]),
    meetings ? Meeting.find({ $and: [access.meeting], status: { $ne: 'cancelled' }, startsAt: range }).lean() : [],
  ]);
  const days = {};
  for (const d of deadlines) days[d._id] = { deadlines: d.n, meetings: 0 };
  for (const m of monthMeetings) {
    const key = dayKey(m.startsAt, org.timeZone);
    (days[key] ??= { deadlines: 0, meetings: 0 }).meetings += 1;
  }
  return { month: first, days };
}

/** Which layout suits the caller. The data is already limited by scope, whatever the layout. */
function variantFor(roles, scope) {
  const keys = roles.map((r) => r.key);
  const order = [['super_admin', 'founder'], ['founder', 'founder'], ['operations_director', 'operations'], ['hr_executive', 'hr'], ['project_manager', 'manager'], ['employee', 'employee'], ['checker', 'checker']];
  return order.find(([key]) => keys.includes(key))?.[1] ?? (scope === 'organization' ? 'founder' : 'employee');
}

export async function getDashboard(context) {
  const { user, scope, permissions } = context;
  const can = (p) => Boolean(permissions[p]);
  const [access, time] = await Promise.all([accessFor(context), orgClock(user.organization)]);
  const { now, today, todayKey, org } = time;

  const [counts, statuses, load, projects, trendData, deadlines, reviews, blocked, activity, meetings, vacancies, pods, month, demo] = await Promise.all([
    Promise.all(METRIC_KEYS.map(async (key) => [key, await SOURCES[METRICS[key].entity].model.countDocuments(queryFor(key, access, time))])),
    Task.aggregate([{ $match: { ...access.task, isLeaf: true, kind: { $ne: 'recurring' } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    workload(access.employee, time),
    projectCards({ $and: [access.project, { status: { $in: [...RUNNING_STATUSES, 'on_hold'] } }] }, time, {}),
    taskTrend(access, time),
    Task.find({ ...access.task, isCard: true, status: { $in: PENDING_STATUSES }, dueDate: { $gte: today } }).sort('dueDate _id').limit(6).populate('project').populate('assignee').lean(),
    Task.find(queryFor('pendingReviews', access, time)).sort('submittedAt').limit(5).populate('project').populate('assignee').populate('checker').lean(),
    Task.find(queryFor('blockedTasks', access, time)).sort('plannedStartDate').limit(5).populate('project').populate('assignee').lean(),
    recentActivity(access),
    can('meetings.view') ? Meeting.find({ $and: [access.meeting], status: 'scheduled', startsAt: { $gte: now } }).sort('startsAt').limit(5).populate('project').lean() : [],
    can('pods.view') ? Position.find({ organization: user.organization, isOccupied: false }).sort('code').populate('pod').populate({ path: 'backupPosition', populate: 'holder' }).lean() : [],
    Pod.find({ organization: user.organization, isActive: true }).sort('name').lean(),
    calendar(access, time, can('meetings.view')),
    Task.exists({ organization: user.organization, isDemo: true }),
  ]);

  const statusCounts = Object.fromEntries(statuses.map((s) => [s._id, s.n]));
  const working = load.people.filter((p) => p.capacity > 0);
  const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
  const utilization = working.length ? percent(sum(working, 'planned'), sum(working, 'capacity')) : null;

  return {
    variant: variantFor(user.roles, scope), scope, date: todayKey, timeZone: org.timeZone, organization: org.name, hasDemoData: Boolean(demo),
    kpis: { ...Object.fromEntries(counts), utilization, ...progressOf(statusCounts) },
    trend: { days: trendData.days, completedThisWeek: trendData.completedThisWeek, completedLastWeek: trendData.completedLastWeek, change: trendData.change },
    statusCounts, projects, workload: load,
    bottlenecks: load.people.filter((p) => p.planned > p.capacity).sort((a, b) => b.planned - b.capacity - (a.planned - a.capacity)).slice(0, 5),
    pods: scope !== 'organization' ? [] : pods.map((pod) => {
      const theirs = projects.filter((p) => String(p.podId) === String(pod._id));
      const members = working.filter((p) => p.pod === pod.name);
      return {
        id: pod._id, name: pod.name, projects: theirs.length, members: members.length, overdue: sum(theirs, 'overdue'),
        completion: percent(sum(theirs, 'completed'), sum(theirs, 'total')),
        utilization: members.length ? percent(sum(members, 'planned'), sum(members, 'capacity')) : null,
      };
    }),
    deadlines: deadlines.map(taskView),
    reviews: reviews.map((t) => ({ ...taskView(t), submittedAt: t.submittedAt, checker: t.checker?.name })),
    blocked: blocked.map((t) => ({ ...taskView(t), date: t.plannedStartDate })),
    activity, calendar: month,
    meetings: meetings.map((m) => ({ id: m._id, title: m.title, project: m.project?.name, startsAt: m.startsAt })),
    vacancies: vacancies.map((v) => ({ id: v._id, code: v.code, title: v.title, pod: v.pod?.name ?? 'Shared', coveredBy: v.backupPosition && { code: v.backupPosition.code, name: v.backupPosition.holder?.name ?? null } })),
  };
}
