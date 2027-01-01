import { lazy, Suspense, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { DataForm } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Pagination } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/Button';
import { Details, FilterSelect, Tabs } from '@/components/ui/Controls';
import { Avatar, Pill, ProgressBar, ProgressRing, Skeleton, StatusBadge } from '@/components/ui/Display';
import { ConfirmationDialog } from '@/components/ui/Overlay';
import { FilesTab } from '@/features/clients/ClientPages';
import { ApprovalsList } from '@/features/meetings/ApprovalsPage';
import { MeetingsList } from '@/features/meetings/MeetingsPage';
import { AddTaskButton, TaskViews } from '@/features/work/WorkPages';
import { History } from '@/features/work/TaskPanel';
import { useBasics, useGet, useOptions, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { plural, shortDate } from '@/utils/format';
import { PRIORITIES } from '@/utils/status';
import { Board } from './Board';
import { Roadmap } from './Roadmap';
import { toast } from 'sonner';

const CalendarView = lazy(() => import('@/features/work/CalendarView'));

function Overview({ p, zone }) {
  const s = p.summary;
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <SectionCard title="Progress" bodyClassName="flex flex-wrap items-center gap-6"><ProgressRing value={s.completion} label={`${s.completion}% complete`}><p className="font-display text-2xl font-semibold">{s.completion}%</p><p className="text-xs text-subtle">complete</p></ProgressRing><dl className="space-y-1.5 text-[13px]">{[['Activities done', `${s.completed} of ${s.total}`], ['Skipped', s.skipped], ['Cleared', `${s.clearance}%`], ['Expected by now', `${s.planned}%`], ['Open tasks', s.pending], ['Overdue', s.overdue]].map(([k, v]) => <div key={k} className="flex justify-between gap-6"><dt className="text-subtle">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}</dl></SectionCard>
      <SectionCard title="Details" className="xl:col-span-2"><Details items={[['Client', <Link key="c" to={`/clients/${p.client?.id}`} className="font-medium underline">{p.client?.companyName}</Link>], ['Project manager', p.projectManager?.name], /* PODS OFF: ['Pod', p.pod?.name], */ ['Team', p.members?.map((m) => m.name).join(', ')], ['Workflow', `${p.template?.name ?? 'None'}, version ${p.workflowNumber ?? '–'}`], ['Started', p.startDate && shortDate(p.startDate, zone)], ['Go-live', p.expectedGoLiveDate && shortDate(p.expectedGoLiveDate, zone)], ['Expected completion', p.expectedCompletionDate && shortDate(p.expectedCompletionDate, zone)], ['Services', p.services?.length > 0 && <span className="flex flex-wrap gap-1.5">{p.services.map((x) => <Pill key={x}>{x}</Pill>)}</span>]]} />{p.description && <p className="mt-4 whitespace-pre-wrap">{p.description}</p>}</SectionCard>
      <SectionCard title="Stages" className="xl:col-span-3"><ol className="space-y-3">{p.stages.map((x) => <li key={x.order} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[1fr_200px_auto]"><span className="font-medium">{x.order}. {x.title}</span><span className="flex items-center gap-2"><ProgressBar value={x.completion} label={`${x.title} completion`} className="flex-1" /><span className="w-9 text-right text-[13px] tabular-nums">{x.completion}%</span></span><StatusBadge status={x.state} className="justify-self-start" /></li>)}</ol></SectionCard>
    </div>
  );
}

function Team({ p }) {
  const people = [...Map.groupBy(p.allocations.filter((a) => a.employee), (a) => a.employee.id).values()];
  return <SectionCard title="Team" description="Who does and checks each kind of work on this project"><ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"><li className="flex items-center gap-3 rounded-[14px] border p-3"><Avatar name={p.projectManager?.name} /><div><p className="font-medium">{p.projectManager?.name}</p><p className="text-[13px] text-subtle">Owns the project</p></div></li>{people.map((list) => <li key={list[0].employee.id} className="flex items-start gap-3 rounded-[14px] border p-3"><Avatar name={list[0].employee.name} /><div className="min-w-0 flex-1"><p className="font-medium">{list[0].employee.name}</p><p className="text-[13px] text-subtle">{list[0].employee.designation}</p><p className="mt-1 text-[13px]">{[['Does', list.filter((a) => !a.role.includes('>')).map((a) => a.role)], ['Checks', list.filter((a) => a.role.includes('>')).map((a) => a.role.split('>')[0])]].filter(([, r]) => r.length).map(([k, r]) => `${k} ${[...new Set(r)].join(', ')}`).join('. ')}</p></div><StatusBadge status={list[0].employee.availability} /></li>)}</ul></SectionCard>;
}

function Activity({ id }) {
  const [page, setPage] = useState(1);
  const query = useGet(`/projects/${id}/activity`, { page });
  return <Card><QueryView query={query}>{(rows, meta) => (rows.length ? <><div className="p-5 pl-7"><History events={rows} withTask /></div><Pagination meta={meta} onPage={setPage} /></> : <EmptyState title="Nothing has happened yet" />)}</QueryView></Card>;
}

function Settings({ p, zone }) {
  const { run, act, busy } = useSend();
  const [asking, setAsking] = useState(null);
  const due = p.expectedCompletionDate && new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(p.expectedCompletionDate));
  const closed = ['completed', 'cancelled', 'archived'].includes(p.status);
  const moves = [p.status === 'on_hold' || closed ? ['active', 'Resume project', 'Work continues from the current stage.'] : ['on_hold', 'Put on hold', 'Recurring tasks and alerts stop until you resume it.'], !closed && ['completed', 'Complete project', 'Every task must be completed or skipped.'], !closed && ['cancelled', 'Cancel project', 'Work stops. Nothing is deleted.', true], closed && p.status !== 'archived' && ['archived', 'Archive project', 'It leaves the lists. Nothing is deleted.']].filter(Boolean);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <SectionCard title="Project settings"><DataForm key={p.version} fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true }, { name: 'expectedCompletionDate', label: 'Expected completion', type: 'date', required: true }]} values={{ ...p, expectedCompletionDate: due }} submitLabel="Save changes" onSubmit={async ({ expectedCompletionDate, ...v }) => { await run(`/projects/${p.id}`, { ...v, ...(expectedCompletionDate !== due && { expectedCompletionDate }), version: p.version }, 'PATCH'); toast.success('Project saved'); }} /></SectionCard>
      <SectionCard title="Status" description="Stages move the status on by themselves."><ul className="divide-y">{moves.map(([status, label, note, danger]) => <li key={status} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{label}</p><p className="text-[13px] text-subtle">{note}</p></div><Button variant={danger ? 'danger' : 'outline'} onClick={() => setAsking({ status, label, note, danger })}>{label}</Button></li>)}</ul></SectionCard>
      <ConfirmationDialog open={Boolean(asking)} onOpenChange={(o) => !o && setAsking(null)} title={`${asking?.label}?`} description={asking?.note} confirmLabel={asking?.label} danger={asking?.danger} busy={busy} onConfirm={async () => { await act(`/projects/${p.id}`, { status: asking.status, version: p.version }, { method: 'PATCH', success: 'Status changed' }); setAsking(null); }} />
    </div>
  );
}

export function ProjectPage() {
  const { id } = useParams();
  const can = useCan();
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') ?? 'overview';
  const query = useGet(`/projects/${id}`);
  const zone = useBasics()?.timeZone;
  useTitle(query.data?.name ?? 'Project');
  return (
    <QueryView query={query}>
      {(p) => {
        const tabs = [['overview', 'Overview'], ['board', 'PM board'], ['tasks', 'Tasks'], ['roadmap', 'Roadmap'], ['calendar', 'Calendar'], ['team', 'Team'], ['files', 'Files', 'documents.view'], ['meetings', 'Meetings', 'meetings.view'], ['approvals', 'Approvals', 'approvals.view'], ['activity', 'Activity'], p.can.edit && ['settings', 'Settings']].filter((t) => t && can(t[2])).map(([key, label]) => ({ key, label }));
        return (
          <>
            <PageHeader back={{ to: '/projects', label: 'Projects' }} title={p.name} badge={<><StatusBadge status={p.status} />{p.summary && <StatusBadge status={p.summary.health} />}</>} description={`${p.code} · ${p.client?.companyName} · ${p.currentStage?.name ?? 'Not started'}`} actions={p.can.create && <AddTaskButton project={id} />} />
            <Tabs label="Project sections" tabs={tabs} value={tab} onChange={(t) => setSearch({ tab: t }, { replace: true })} className="mb-4" />
            {tab === 'overview' && <Overview p={p} zone={zone} />}{tab === 'board' && <Board project={p} />}{tab === 'tasks' && <TaskViews fixed={{ project: id }} project={id} />}{tab === 'roadmap' && <Roadmap project={p} />}
            {tab === 'calendar' && <Suspense fallback={<Skeleton className="h-96 rounded-card" />}><CalendarView filters={{ project: id }} /></Suspense>}
            {tab === 'team' && <Team p={p} />}{tab === 'files' && <FilesTab filter={{ project: id }} details={{ project: id }} context={(f) => f.task?.title} />}{tab === 'meetings' && <MeetingsList fixed={{ project: id }} />}{tab === 'approvals' && <ApprovalsList project={id} />}{tab === 'activity' && <Activity id={id} />}{tab === 'settings' && p.can.edit && <Settings p={p} zone={zone} />}
          </>
        );
      }}
    </QueryView>
  );
}

/** Opens one section of any project straight from the menu. Remembers the last project used. */
function Picker({ title, description, children }) {
  useTitle(title);
  const [search, setSearch] = useSearchParams();
  const query = useGet('/projects', { pageSize: 100 });
  const projects = useOptions('/projects');
  const known = (id) => projects.some((p) => p.value === id) && id;
  const id = known(search.get('project')) || known(localStorage.getItem('gv-last-project')) || (query.data?.find((p) => p.pending > 0) ?? query.data?.[0])?.id;
  const detail = useGet(id && `/projects/${id}`);
  const choose = (next) => { localStorage.setItem('gv-last-project', next); setSearch({ project: next }); };
  return (
    <>
      <PageHeader title={title} description={description} actions={projects.length > 0 && <FilterSelect label="Project" all={null} value={id} onChange={choose} options={projects} className="max-w-72" />} />
      <QueryView query={query}>{(list) => (list.length ? <QueryView query={detail}>{(p) => <div key={p.id}><p className="mb-4 text-on-canvas"><Link to={`/projects/${p.id}`} className="font-medium text-ink underline">{p.name}</Link> · {p.client?.companyName} · {p.projectManager?.name}, {p.pod?.name} · {plural(p.summary?.pending ?? 0, 'open task')}</p>{children(p)}</div>}</QueryView> : <Card><EmptyState title="No projects yet">Projects you can see appear here.</EmptyState></Card>)}</QueryView>
    </>
  );
}
export const BoardPage = () => <Picker title="PM board" description="Assign, follow and finish the work of one project">{(p) => <Board project={p} />}</Picker>;
export const RoadmapPage = () => <Picker title="Project roadmap" description="The plan, what happened, and what is in the way">{(p) => <Roadmap project={p} />}</Picker>;
