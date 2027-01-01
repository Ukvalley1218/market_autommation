import { CalendarDays, ChartNoAxesGantt, KanbanSquare, LayoutGrid, List, Plus } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/cards/Card';
import { ProjectCard } from '@/components/cards/ProjectCard';
import { EmptyState, ErrorState } from '@/components/feedback/States';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable, Pagination } from '@/components/tables/DataTable';
import { col, linkCell } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput, ViewSwitch } from '@/components/ui/Controls';
import { ProgressBar, Skeleton, StatusBadge } from '@/components/ui/Display';
import { useBasics, useGet, useListParams } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { shortDate } from '@/utils/format';
import { optionsOf, PRIORITIES } from '@/utils/status';

const CalendarView = lazy(() => import('@/features/work/CalendarView'));
const VIEWS = [{ key: 'grid', label: 'Grid', icon: LayoutGrid }, { key: 'list', label: 'List', icon: List }, { key: 'board', label: 'Board', icon: KanbanSquare }, { key: 'timeline', label: 'Timeline', icon: ChartNoAxesGantt }, { key: 'calendar', label: 'Calendar', icon: CalendarDays }];
const STATUSES = ['draft', 'onboarding', 'active', 'on_hold', 'under_review', 'go_live', 'ongoing', 'completed', 'cancelled', 'archived'];

const LinkedCard = ({ p, zone }) => <Link to={`/projects/${p.id}`} className="block min-w-0 rounded-[14px] bg-card transition-shadow hover:shadow-float"><ProjectCard project={p} timeZone={zone} /></Link>;

/** Projects as bars between start and due date. The line marks today. */
function Timeline({ projects, zone }) {
  const times = projects.flatMap((p) => [p.startDate, p.dueDate]).filter(Boolean).map((d) => +new Date(d));
  const from = Math.min(...times), span = Math.max(1, Math.max(...times) - from);
  const at = (d) => ((+new Date(d) - from) / span) * 100;
  const today = at(Date.now());
  return (
    <Card className="overflow-x-auto p-5">
      <div className="min-w-160">
        <div className="mb-3 flex justify-between pl-52 text-xs text-subtle"><span>{shortDate(from, zone)}</span><span>{shortDate(from + span, zone)}</span></div>
        <ul className="space-y-3">{projects.map((p) => (
          <li key={p.id} className="flex items-center gap-3"><Link to={`/projects/${p.id}`} className="w-49 shrink-0 truncate font-medium hover:underline">{p.name}</Link>
            <div className="relative h-7 flex-1 rounded-lg bg-hover">
              <div className="absolute inset-y-0 overflow-hidden rounded-lg bg-primary/20" style={{ left: `${at(p.startDate)}%`, width: `${Math.max(1, at(p.dueDate) - at(p.startDate))}%` }} title={`${shortDate(p.startDate, zone)} to ${shortDate(p.dueDate, zone)}, ${p.completion}% complete`}><div className="h-full bg-accent/70" style={{ width: `${p.completion}%` }} /></div>
              {today >= 0 && today <= 100 && <span className="absolute -inset-y-1.5 w-0.5 bg-ink" style={{ left: `${today}%` }} aria-hidden />}
            </div><span className="w-10 text-right text-[13px] font-medium tabular-nums">{p.completion}%</span></li>
        ))}</ul>
      </div>
    </Card>
  );
}

export function ProjectGrid({ filter = {} }) {
  const [params, set] = useListParams({ view: 'grid', sort: 'expectedCompletionDate' });
  const can = useCan();
  const zone = useBasics()?.timeZone;
  // PODS OFF: const pods = useOptions(can('pods.view') ? '/pods' : null);
  const all = ['board', 'timeline'].includes(params.view);
  const query = useGet(params.view === 'calendar' ? null : '/projects', { ...filter, search: params.search, status: params.status, pod: params.pod, priority: params.priority, sort: params.sort, ...(all ? { pageSize: 100 } : { page: params.page, pageSize: params.view === 'grid' ? 12 : 20 }) });
  const rows = query.data ?? [];
  const body = () => {
    if (params.view === 'calendar') return <Suspense fallback={<Skeleton className="h-96 rounded-card" />}><CalendarView filters={{ pod: params.pod }} /></Suspense>;
    if (query.isError) return <Card><ErrorState error={query.error} onRetry={query.refetch} /></Card>;
    if (query.isPending) return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-56 rounded-card" />)}</div>;
    if (!rows.length) return <Card><EmptyState title="No projects here" action={can('projects.create') && <Button asChild><Link to="/projects/new">New project</Link></Button>}>Change the filters, or start a project for a client.</EmptyState></Card>;
    if (params.view === 'list') return <Card><DataTable label="Projects" rows={rows} meta={query.meta} sort={params.sort} onSort={(sort) => set({ sort })} onPage={(page) => set({ page })} columns={[col('name', 'Project', (p) => linkCell(`/projects/${p.id}`, p.name, p.client), true), col('manager', 'Project manager', (p) => p.manager), /* PODS OFF: col('pod', 'Pod', (p) => p.pod), */ col('stage', 'Stage', (p) => p.stage?.name ?? ''), col('status', 'Status', (p) => <StatusBadge status={p.status} />), col('health', 'Health', (p) => <StatusBadge status={p.health} />), col('completion', 'Completion', (p) => <span className="flex min-w-28 items-center gap-2"><ProgressBar value={p.completion} label={`${p.name} completion`} className="flex-1" />{p.completion}%</span>), col('expectedCompletionDate', 'Due', (p) => shortDate(p.dueDate, zone), true)]} /></Card>;
    if (params.view === 'timeline') return <Timeline projects={rows} zone={zone} />;
    if (params.view === 'board') return <div className="flex gap-3 overflow-x-auto pb-3">{STATUSES.filter((s) => rows.some((p) => p.status === s)).map((s) => <section key={s} className="w-80 shrink-0 rounded-card bg-hover/70 p-2.5"><h3 className="flex items-center gap-2 px-1 pb-2"><StatusBadge status={s} /><span className="text-[13px] text-subtle">{rows.filter((p) => p.status === s).length}</span></h3><div className="space-y-2">{rows.filter((p) => p.status === s).map((p) => <LinkedCard key={p.id} p={p} zone={zone} />)}</div></section>)}</div>;
    return <><div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map((p) => <LinkedCard key={p.id} p={p} zone={zone} />)}</div>{query.meta.pageCount > 1 && <Card className="mt-4"><Pagination meta={query.meta} onPage={(page) => set({ page })} /></Card>}</>;
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ViewSwitch views={VIEWS} value={params.view} onChange={(view) => set({ view })} />
        <SearchInput value={params.search} onChange={(search) => set({ search })} label="Search projects" />
        <FilterSelect label="Statuses" value={params.status} onChange={(status) => set({ status })} options={optionsOf(...STATUSES)} />
        <FilterSelect label="Priorities" value={params.priority} onChange={(priority) => set({ priority })} options={PRIORITIES} />
        {/* PODS OFF: {pods.length > 0 && <FilterSelect label="Pods" value={params.pod} onChange={(pod) => set({ pod })} options={pods} />} */}
      </div>
      {body()}
    </>
  );
}

export default function ProjectsPage() {
  useTitle('Projects');
  const can = useCan();
  return <><PageHeader title="Projects" description="Client work from onboarding to ongoing operations" actions={can('projects.create') && <Button asChild><Link to="/projects/new"><Plus />New project</Link></Button>} /><ProjectGrid /></>;
}
