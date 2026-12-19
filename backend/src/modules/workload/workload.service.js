import { addDays, startOfDay, workingDaysFrom } from '../../utils/time.js';
import { percent } from '../dashboard/metrics.js';
import { Employee, Leave } from '../organization/organization.models.js';
import { EFFORT_STATUSES, Task } from '../tasks/task.model.js';

/** Estimated effort against capacity per working day. Overdue work counts on the first day; approved leave removes capacity. */
export async function workload(employeeFilter, { org, todayKey, calendar }, count = 5) {
  const days = workingDaysFrom(todayKey, count, calendar);
  const people = await Employee.find({ ...employeeFilter, employmentStatus: 'active' }).sort('name').populate('pod', 'name').lean();
  const ids = people.map((p) => p._id);
  const [rows, leaves] = await Promise.all([
    Task.aggregate([
      { $match: { organization: org._id, assignee: { $in: ids }, isCard: true, status: { $in: EFFORT_STATUSES }, dueDate: { $lt: startOfDay(addDays(days.at(-1), 1), org.timeZone) } } },
      {
        $group: {
          _id: { who: '$assignee', day: { $dateToString: { date: '$dueDate', format: '%Y-%m-%d', timezone: org.timeZone } } },
          minutes: { $sum: { $ifNull: ['$estimatedMinutes', 0] } }, tasks: { $sum: 1 }, unestimated: { $sum: { $cond: [{ $gt: ['$estimatedMinutes', 0] }, 0, 1] } },
        },
      },
    ]),
    Leave.find({ employee: { $in: ids }, status: 'approved', from: { $lte: days.at(-1) }, to: { $gte: days[0] } }).lean(),
  ]);
  let unestimated = 0;
  const load = new Map(people.map((p) => [String(p._id), { tasks: 0, minutes: days.map(() => 0) }]));
  for (const row of rows) {
    const entry = load.get(String(row._id.who));
    // Work due before a working day (overdue, or due on a day off) lands on the next one.
    const index = days.findIndex((d) => d >= row._id.day);
    entry.minutes[index === -1 ? days.length - 1 : index] += row.minutes;
    entry.tasks += row.tasks;
    unestimated += row.unestimated;
  }
  return {
    days, unestimated,
    people: people.map((p) => {
      const { minutes, tasks } = load.get(String(p._id));
      const away = leaves.filter((l) => l.employee.equals(p._id));
      const daily = p.dailyCapacityMinutes ?? org.dailyCapacityMinutes;
      const capacities = days.map((d, i) => (away.some((l) => l.from <= d && l.to >= d) || (p.availability === 'unavailable') || (p.availability === 'on_leave' && i === 0) ? 0 : daily));
      const planned = minutes.reduce((a, b) => a + b, 0);
      const capacity = capacities.reduce((a, b) => a + b, 0);
      return {
        id: p._id, name: p.name, designation: p.designation, pod: p.pod?.name ?? null, availability: p.availability, tasks, planned, capacity, utilization: capacity ? percent(planned, capacity) : null,
        days: minutes.map((m, i) => ({ minutes: m, load: capacities[i] ? percent(m, capacities[i]) : null, away: !capacities[i] })),
      };
    }),
  };
}
