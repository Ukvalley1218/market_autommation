import { ArrowRight, FileDown, Printer } from 'lucide-react';
import { lazy, Suspense, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/Button';
import { FilterSelect } from '@/components/ui/Controls';
import { Skeleton, StatusBadge } from '@/components/ui/Display';
import { inputClass } from '@/components/ui/Field';
import { Menu, MenuItem } from '@/components/ui/Overlay';
import { toQuery, useBasics, useGet, useListParams, useOptions, usePeople } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { download } from '@/services/api';
import { useCan } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { dateTime, number, plural, shortDate } from '@/utils/format';
import { optionsOf, TASK_STATUSES } from '@/utils/status';

const BarList = lazy(() => import('@/components/charts/BarList'));
const PAGE = 50;

export function ReportsPage() {
  useTitle('Reports & analytics');
  const query = useGet('/reports');
  return (
    <>
      <PageHeader title="Reports & analytics" description="Figures you can filter, print and export. Each one says how it is worked out." />
      <QueryView query={query}>{(list) => <div className="grid items-start gap-4 md:grid-cols-2">{[...Map.groupBy(list, (r) => r.group)].map(([group, reports]) => <SectionCard key={group} title={group}><ul className="divide-y">{reports.map((r) => <li key={r.key}><Link to={`/reports/${r.key}`} className="group flex min-h-11 items-center justify-between py-2 font-medium hover:text-primary-text">{r.title}<ArrowRight className="size-4 text-subtle group-hover:text-primary-text" aria-hidden /></Link></li>)}</ul></SectionCard>)}</div>}</QueryView>
    </>
  );
}

export function ReportView({ reportKey, title, back }) {
  const can = useCan();
  const [params, set] = useListParams();
  const { page = 1, sort, ...filters } = params;
  const query = useGet(`/reports/${reportKey}`, filters, { placeholderData: undefined });
  useTitle(query.data?.title ?? title ?? 'Report');
  const zone = useBasics()?.timeZone;
  const projects = useOptions(can('projects.view') ? '/projects' : null), clients = useOptions(can('clients.view') ? '/clients' : null, (c) => c.companyName); // PODS OFF: pods = useOptions(can('pods.view') ? '/pods' : null)
  const { options: people } = usePeople();
  const show = (value, type) => (value == null ? '' : type === 'percent' ? `${value}%` : type === 'number' ? number(value) : type === 'date' ? shortDate(value, zone) : type === 'datetime' ? dateTime(value, zone) : type === 'status' ? <StatusBadge status={value} /> : value);
  const rows = useMemo(() => {
    const list = (query.data?.rows ?? []).map((r, i) => ({ ...r, id: `${r.id ?? 'row'}-${i}` }));
    if (!sort) return list;
    const key = sort.replace('-', ''), way = sort.startsWith('-') ? -1 : 1;
    return list.sort((a, b) => (a[key] == null ? 1 : b[key] == null ? -1 : way * (typeof a[key] === 'number' ? a[key] - b[key] : String(a[key]).localeCompare(String(b[key])))));
  }, [query.data, sort]);
  const save = (format) => download(`/reports/${reportKey}${toQuery({ ...filters, format })}`).catch((e) => toast.error(e.message));
  return (
    <>
      <PageHeader back={back} title={title ?? query.data?.title ?? 'Report'} description={query.data?.note} actions={<><Button variant="outline" onClick={() => window.print()}><Printer />Print</Button>{can('reports.export') && <Menu label="Export" trigger={<Button><FileDown />Export</Button>}>{[['csv', 'CSV'], ['xlsx', 'Excel'], ['pdf', 'PDF']].map(([f, label]) => <MenuItem key={f} onSelect={() => save(f)}>{label}</MenuItem>)}</Menu>}</>} />
      <div className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        {[['from', 'From'], ['to', 'To']].map(([k, label]) => <label key={k} className="text-xs text-on-canvas">{label}<input type="date" value={filters[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} className={cn(inputClass, 'block h-10 w-40')} /></label>)}
        {projects.length > 0 && <FilterSelect label="Projects" value={filters.project} onChange={(project) => set({ project })} options={projects} />}
        {clients.length > 0 && <FilterSelect label="Clients" value={filters.client} onChange={(client) => set({ client })} options={clients} />}{/* PODS OFF: {pods.length > 0 && <FilterSelect label="Pods" value={filters.pod} onChange={(pod) => set({ pod })} options={pods} />} */}
        <FilterSelect label="People" value={filters.assignee} onChange={(assignee) => set({ assignee })} options={people} /><FilterSelect label="Statuses" value={filters.status} onChange={(status) => set({ status })} options={optionsOf(...TASK_STATUSES)} />
        {Object.keys(filters).length > 0 && <Button variant="ghost" onClick={() => set(Object.fromEntries(Object.keys(filters).map((k) => [k, ''])))}>Clear</Button>}
      </div>
      <QueryView query={query}>
        {(report) => (
          <div className="space-y-4">
            {report.chart && rows.length > 0 && <Card className="p-5"><Suspense fallback={<Skeleton className="h-60" />}><BarList rows={rows} {...report.chart} /></Suspense></Card>}
            <Card className="overflow-x-auto">
              <DataTable label={report.title} rows={rows.slice((page - 1) * PAGE, page * PAGE)} sort={sort} onSort={(s) => set({ sort: s })} onPage={(p) => set({ page: p })} meta={rows.length > PAGE ? { page: Number(page), pageSize: PAGE, total: rows.length, pageCount: Math.ceil(rows.length / PAGE) } : undefined} empty={<EmptyState title="No records match">Change the dates or filters.</EmptyState>}
                columns={report.columns.map((c, i) => ({ id: c.key, meta: { title: c.label, sortable: true, mobileLabel: i > 0, className: ['number', 'percent'].includes(c.type) ? 'tabular-nums' : '' }, cell: ({ row: { original: r } }) => (i === (report.key === 'activity' ? 3 : report.columns.some((x) => x.key === 'title') && report.columns[0].key === 'code' ? 1 : 0) && r.link ? <Link to={r.link} className="font-medium hover:underline">{show(r[c.key], c.type)}</Link> : show(r[c.key], c.type)) }))} />
            </Card>
            {report.total > report.rows.length && <p className="text-[13px] text-on-canvas">Showing the first {plural(report.rows.length, 'row')} of {number(report.total)}. An export holds all of them.</p>}
          </div>
        )}
      </QueryView>
    </>
  );
}
export function ReportPage() { const { key } = useParams(); return <ReportView key={key} reportKey={key} back={{ to: '/reports', label: 'Reports' }} />; }
export const QualityPage = () => <ReportView reportKey="quality" title="Quality reports" />;
export const ActivityPage = () => <ReportView reportKey="activity" title="Activity logs" />;
