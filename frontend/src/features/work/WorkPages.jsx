import { CalendarDays, KanbanSquare, List, Plus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { toast } from 'sonner';
import { Card } from '@/components/cards/Card';
import { MetricCard } from '@/components/cards/MetricCard';
import { EmptyState, ErrorState } from '@/components/feedback/States';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col, linkCell } from '@/components/tables/ResourcePage';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput, Tabs, ViewSwitch } from '@/components/ui/Controls';
import { Skeleton, StatusBadge } from '@/components/ui/Display';
import { useBasics, useGet, useListParams, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan, useUser } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { ago, dateTime, shortDate } from '@/utils/format';
import { optionsOf, PRIORITIES, TASK_STATUSES } from '@/utils/status';
import { Kanban } from './Kanban';
import { CircleCheckBig, Clock, CornerUpLeft, TriangleAlert } from 'lucide-react';

const CalendarView = lazy(() => import('./CalendarView'));
const VIEWS = [{ key: 'list', label: 'List', icon: List }, { key: 'board', label: 'Board', icon: KanbanSquare }, { key: 'calendar', label: 'Calendar', icon: CalendarDays }];
const DUE = [{ value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Due today' }, { value: 'week', label: 'Due in 7 days' }];

const isLate = (t) => t.dueDate && new Date(t.dueDate) < new Date() && !['completed', 'skipped', 'deferred'].includes(t.status);
export const taskColumns = (zone, mine) => [
  col('title', 'Task', (t) => linkCell(`/tasks/${t.id}`, t.title, `${t.code} · ${t.project?.name ?? ''}`), true),
  ...(mine ? [] : [col('assignee', 'Done by', (t) => t.assignee?.name ?? <span className="text-subtle">No one</span>)]),
  col('checker', 'Checked by', (t) => (t.reviewSkipped ? <span className="text-subtle">Review skipped</span> : t.checker?.name ?? <span className="text-subtle">No one</span>)),
  col('status', 'Status', (t) => <StatusBadge status={t.status} />),
  col('priority', 'Priority', (t) => <StatusBadge status={t.priority} />),
  col('dueDate', 'Due', (t) => (t.dueDate ? <span className={cn('whitespace-nowrap', isLate(t) && 'font-medium text-danger-text')}>{shortDate(t.dueDate, zone)}{isLate(t) && ', overdue'}</span> : '')),
].map((c) => (c.id === 'dueDate' ? { ...c, meta: { ...c.meta, sortable: true } } : c));

/** List, board and calendar over the same filtered tasks. */
export function TaskViews({ fixed = {}, mine, statuses = TASK_STATUSES, project, extraFilters = [] }) {
  const [params, set] = useListParams({ view: 'list', sort: 'dueDate', ...(mine && { status: 'pending' }) });
  const zone = useBasics()?.timeZone;
  const { employee } = useUser();
  const names = ['search', 'status', 'priority', 'due', ...extraFilters.map((f) => f.name)];
  const filter = Object.fromEntries(names.filter((k) => params[k] && params[k] !== 'all' && !(k === 'status' && params.view === 'board')).map((k) => [k, params[k]]));
  const isBoard = params.view === 'board';
  const query = useGet(params.view === 'calendar' ? null : '/tasks', { ...fixed, ...filter, sort: params.sort, ...(isBoard ? { pageSize: 100 } : { page: params.page }) });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ViewSwitch views={VIEWS} value={params.view} onChange={(view) => set({ view })} />
        {params.view !== 'calendar' && <>
          <SearchInput value={params.search} onChange={(search) => set({ search })} label="Search tasks" />
          {!isBoard && <FilterSelect label="Statuses" value={params.status} onChange={(status) => set({ status })} all={mine ? null : undefined} options={mine ? [{ value: 'pending', label: 'Open tasks' }, { value: 'all', label: 'All statuses' }, ...optionsOf(...statuses)] : optionsOf(...statuses)} />}
          <FilterSelect label="Priorities" value={params.priority} onChange={(priority) => set({ priority })} options={PRIORITIES} />
          <FilterSelect label="Due dates" all="Any due date" value={params.due} onChange={(due) => set({ due })} options={DUE} />
          {extraFilters.map((f) => <FilterSelect key={f.name} label={f.label} value={params[f.name]} onChange={(v) => set({ [f.name]: v })} options={f.options} />)}
        </>}
      </div>
      {params.view === 'calendar' ? <Suspense fallback={<Skeleton className="h-96" />}><CalendarView filters={{ ...(mine && { employee: employee?.id }), project }} /></Suspense>
        : query.isError ? <Card><ErrorState error={query.error} onRetry={query.refetch} /></Card>
          : isBoard ? <>{query.isPending ? <Skeleton className="h-96 rounded-card" /> : <Kanban tasks={query.data} statuses={statuses} timeZone={zone} />}{query.meta?.total > 100 && <p className="mt-2 text-[13px] text-on-canvas">The board shows the first 100 of {query.meta.total} tasks. Use the filters to narrow it down.</p>}</>
            : <Card><DataTable label="Tasks" columns={taskColumns(zone, mine)} rows={query.data} meta={query.meta} loading={query.isPending} sort={params.sort} onSort={(sort) => set({ sort })} onPage={(page) => set({ page })} empty={<EmptyState icon={CircleCheckBig} title="No tasks here">{Object.keys(filter).length ? 'Change the filters to see more.' : 'Tasks appear here once they are assigned.'}</EmptyState>} /></Card>}
    </>
  );
}

export function MyTasksPage() {
  useTitle('My tasks');
  const { employee } = useUser();
  return (
    <>
      <PageHeader title="My tasks" description="Work assigned to you" />
      {employee ? <TaskViews mine fixed={{ mine: 'doing' }} statuses={['assigned', 'in_progress', 'changes_required', 'submitted', 'checker_approved', 'completed']} /> : <Card><EmptyState title="Your account is not linked to an employee">An administrator can link it in User Management.</EmptyState></Card>}
    </>
  );
}

/** Adds work by hand to a running project. */
export function AddTaskButton({ project }) {
  const [open, setOpen] = useState(false);
  const { run } = useSend();
  const { options } = usePeople();
  const projects = useOptions(open && !project ? '/projects' : null);
  const fields = [
    { name: 'title', label: 'Title', required: true, wide: true }, ...(project ? [] : [{ name: 'project', label: 'Project', type: 'select', options: projects, required: true, wide: true }]), { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
    { name: 'assignee', label: 'Done by', type: 'select', options, required: true }, { name: 'checker', label: 'Checked by', type: 'select', options, required: true }, { name: 'dueDate', label: 'Due date', type: 'date', required: true }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true },
    { name: 'estimatedMinutes', label: 'Estimate in minutes', type: 'number', min: 0 }, { name: 'requiredReport', label: 'Report to ask for' }, { name: 'subtasks', label: 'Subtasks', type: 'lines' },
  ];
  return <><Button onClick={() => setOpen(true)}><Plus />Add task</Button><FormModal open={open} onClose={() => setOpen(false)} title="Add task" description="It joins the project’s current stage." fields={fields} values={{ priority: 'medium' }} submitLabel="Add task" onSubmit={async (v) => { await run('/tasks', { ...(project && { project }), ...v }); toast.success('Task added'); }} /></>;
}

export function TasksPage() {
  useTitle('Task management');
  const can = useCan();
  const { options } = usePeople();
  const projects = useOptions('/projects');
  return (
    <>
      <PageHeader title="Task management" description="Every task you can see" actions={can('tasks.create') && <AddTaskButton />} />
      <TaskViews extraFilters={[{ name: 'project', label: 'Projects', options: projects }, { name: 'assignee', label: 'People', options }]} />
    </>
  );
}

export function ReviewsPage() {
  useTitle('My reviews');
  const [params, set] = useListParams({ view: 'pending' });
  const summary = useGet('/reviews/summary').data;
  const query = useGet('/reviews', { view: params.view, page: params.page });
  const zone = useBasics()?.timeZone;
  const past = ['approved', 'returned'].includes(params.view);
  const columns = past ? [
    col('task', 'Task', (r) => (r.task ? linkCell(`/tasks/${r.task.id}`, r.task.title, r.task.project?.name) : 'Removed')), col('by', 'Submitted by', (r) => r.submittedBy?.name), col('decision', 'Decision', (r) => <StatusBadge status={r.decision} />), col('comment', 'Your comment', (r) => r.comment ?? ''), col('at', 'Decided', (r) => dateTime(r.decidedAt, zone)),
  ] : [
    col('task', 'Task', (t) => linkCell(`/tasks/${t.id}`, t.title, t.project?.name)), col('by', 'Done by', (t) => t.assignee?.name), col('since', 'Waiting since', (t) => ago(t.submittedAt)), col('priority', 'Priority', (t) => <StatusBadge status={t.priority} />), col('due', 'Due', (t) => <span className={cn(isLate(t) && 'font-medium text-danger-text')}>{shortDate(t.dueDate, zone)}{isLate(t) && ', overdue'}</span>),
  ];
  const cards = [['Waiting', 'pending', Clock], ['Urgent', 'urgent', TriangleAlert], ['Approved', 'approved', CircleCheckBig], ['Returned', 'returned', CornerUpLeft]];
  return (
    <>
      <PageHeader title="My reviews" description="Work waiting for your decision, and the decisions you made" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([label, key, icon]) => <MetricCard key={key} icon={icon} label={label} value={summary?.[key] ?? '–'} />)}</div>
      <Tabs label="Reviews" value={params.view} onChange={(view) => set({ view })} tabs={cards.map(([label, key]) => ({ key, label }))} className="mb-4" />
      <Card>{query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : <DataTable label="Reviews" columns={columns} rows={query.data} meta={query.meta} loading={query.isPending} onPage={(page) => set({ page })} empty={<EmptyState icon={CircleCheckBig} title={past ? 'No decisions yet' : 'Nothing is waiting for you'} />} />}</Card>
    </>
  );
}

export function CalendarPage() {
  useTitle('Calendar');
  const [params, set] = useListParams();
  const can = useCan();
  const { options } = usePeople();
  const projects = useOptions(can('projects.view') ? '/projects' : null);
  // PODS OFF: const pods = useOptions(can('pods.view') ? '/pods' : null);
  return (
    <>
      <PageHeader title="Calendar" description="Deadlines, meetings, milestones and time off" actions={<>
        <FilterSelect label="Projects" value={params.project} onChange={(project) => set({ project })} options={projects} />
        {/* PODS OFF: {can('pods.view') && <FilterSelect label="Pods" value={params.pod} onChange={(pod) => set({ pod })} options={pods} />} */}
        {can('employees.view') && <FilterSelect label="People" value={params.employee} onChange={(employee) => set({ employee })} options={options} />}
      </>} />
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}><CalendarView filters={{ project: params.project, pod: params.pod, employee: params.employee }} /></Suspense>
    </>
  );
}
