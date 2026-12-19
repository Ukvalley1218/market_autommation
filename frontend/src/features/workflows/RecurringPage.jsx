import { col, linkCell, ResourcePage } from '@/components/tables/ResourcePage';
import { StatusBadge } from '@/components/ui/Display';
import { useGet, useOptions, usePeople } from '@/hooks/useData';
import { day, plural } from '@/utils/format';
import { optionsOf, PRIORITIES } from '@/utils/status';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: String(d), label: WEEK[d] }));
const UNIT = { daily: 'day', weekly: 'week', monthly: 'month', quarterly: 'quarter', yearly: 'year' };
const repeats = (r) => `Every ${r.every === 1 ? UNIT[r.frequency] : plural(r.every, UNIT[r.frequency])}${r.frequency === 'weekly' && r.weekdays?.length ? ` on ${[1, 2, 3, 4, 5, 6, 0].filter((d) => r.weekdays.includes(d)).map((d) => WEEK[d].slice(0, 3)).join(', ')}` : ''}`;

export default function RecurringPage() {
  const projects = useOptions('/projects');
  const { options: people } = usePeople();
  const { data: today } = useGet('/settings/basics');
  return (
    <ResourcePage title="Recurring tasks" noun="recurring task" description="Work that is created again and again. It is counted apart from project completion." path="/recurring-tasks" wide can={{ create: 'recurring.create', edit: 'recurring.edit' }} canEditRow={(r) => r.status !== 'cancelled'}
      filters={[{ name: 'status', label: 'Statuses', options: optionsOf('active', 'paused', 'cancelled') }, { name: 'project', label: 'Projects', options: projects }]}
      toForm={(r) => ({ priority: 'medium', frequency: 'weekly', every: 1, dueInDays: 0, workingDaysOnly: true, status: 'active', startDate: new Intl.DateTimeFormat('en-CA', { timeZone: today?.timeZone }).format(new Date()), ...r })}
      fields={[{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'project', label: 'Project', type: 'select', options: projects, required: true }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true }, { name: 'assignee', label: 'Who does it', type: 'select', options: people, required: true }, { name: 'checker', label: 'Who checks it', type: 'select', options: people, required: true },
        { name: 'frequency', label: 'Repeats', type: 'select', required: true, options: [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Every quarter'], ['yearly', 'Yearly']].map(([value, label]) => ({ value, label })) }, { name: 'every', label: 'Every how many', type: 'number', min: 1, max: 52, required: true, hint: '2 with weekly means every second week.' },
        { name: 'weekdays', label: 'Days', type: 'multi', numeric: true, options: WEEKDAYS, when: (v) => v.frequency === 'weekly', hint: 'None chosen uses the weekday of the first date.' }, { name: 'startDate', label: 'First date', type: 'date', required: true }, { name: 'endDate', label: 'Last date', type: 'date' }, { name: 'dueInDays', label: 'Working days to finish', type: 'number', min: 0, max: 90, required: true, hint: '0 means due the same day.' }, { name: 'estimatedMinutes', label: 'Estimated minutes', type: 'number', min: 0 }, { name: 'workingDaysOnly', label: 'Move to the next working day when it falls on a day off', type: 'checkbox' },
        { name: 'description', label: 'Description', type: 'textarea', rows: 3 }, { name: 'subtasks', label: 'Subtasks', type: 'lines', rows: 3 }, { name: 'acceptanceCriteria', label: 'Accepted when', type: 'lines', rows: 2 }, { name: 'requiredReport', label: 'Report needed', type: 'textarea', rows: 2 }, { name: 'status', label: 'Status', type: 'select', required: true, options: optionsOf('active', 'paused', 'cancelled') }]}
      columns={[col('title', 'Task', (r) => <div><p className="font-medium">{r.title}</p><p className="text-[13px] text-subtle">{repeats(r)}</p></div>, true), col('project', 'Project', (r) => linkCell(`/projects/${r.project?.id}`, r.project?.name)), col('assignee', 'Does / checks', (r) => `${r.assignee?.name} / ${r.checker?.name}`), col('dates', 'Dates', (r) => `${day(r.startDate)}${r.endDate ? ` – ${day(r.endDate)}` : ' onwards'}`), col('last', 'Created up to', (r) => (r.generatedThrough ? day(r.generatedThrough) : 'Not yet')), col('status', 'Status', (r) => <StatusBadge status={r.status} />)]} />
  );
}
