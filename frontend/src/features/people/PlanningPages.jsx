import { CalendarPlus, Check, Repeat2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col } from '@/components/tables/ResourcePage';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/Button';
import { FilterSelect, Tabs } from '@/components/ui/Controls';
import { StatusBadge } from '@/components/ui/Display';
import { useGet, useListParams, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan, useUser } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { day, hours, plural } from '@/utils/format';
import { optionsOf } from '@/utils/status';

const shade = (load) => (load === null ? 'bg-hover text-subtle' : load > 100 ? 'bg-danger-solid text-white' : load > 85 ? 'bg-amber-200 text-amber-950' : load > 50 ? 'bg-teal-200 text-teal-950' : load > 0 ? 'bg-teal-100 text-teal-950' : 'bg-transparent text-subtle');

export function WorkloadPage() {
  useTitle('Resource planning');
  const [params, set] = useListParams({ days: '10' });
  const query = useGet('/workload', { days: params.days });
  return (
    <>
      <PageHeader title="Resource planning" description="Estimated work due each day against what people can do" actions={<FilterSelect label="Days" all={null} value={params.days} onChange={(days) => set({ days })} options={['5', '10', '15', '20'].map((d) => ({ value: d, label: `Next ${d} working days` }))} />} />
      <QueryView query={query}>
        {(w) => (
          <div className="space-y-4">
            {(w.unestimated > 0 || w.unallocated.length > 0) && <div className="rounded-card border border-warning/50 bg-warning/10 p-4 text-[13px]">{w.unestimated > 0 && <p>{plural(w.unestimated, 'task')} with no estimate {w.unestimated === 1 ? 'is' : 'are'} not counted here.</p>}{w.unallocated.length > 0 && <p>{plural(w.unallocated.length, 'task')} without someone to do or check {w.unallocated.length === 1 ? 'it' : 'them'}: {w.unallocated.slice(0, 3).map((t) => <Link key={t.id} to={`/tasks/${t.id}`} className="mr-2 underline">{t.title}</Link>)}</p>}</div>}
            <SectionCard title="Daily load" description="Overdue work counts on the first day. Red is more than a full day.">
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Daily load table"><table className="w-full min-w-200 border-separate border-spacing-1 text-[13px]"><thead><tr className="text-subtle"><th scope="col" className="sticky left-0 z-10 min-w-48 bg-card text-left font-medium">Person</th>{w.days.map((d) => <th key={d} scope="col" className="text-center font-medium whitespace-nowrap">{day(d)}</th>)}<th scope="col" className="text-right font-medium">Total</th></tr></thead>
                <tbody>{w.people.toSorted((a, b) => (b.utilization ?? -1) - (a.utilization ?? -1)).map((p) => <tr key={p.id}><th scope="row" className="sticky left-0 z-10 bg-card py-1 pr-2 text-left font-normal"><Link to={`/employees/${p.id}?tab=workload`} className="font-medium hover:underline">{p.name}</Link><p className="text-xs text-subtle">{p.designation}</p></th>{p.days.map((d, i) => <td key={w.days[i]} title={`${hours(d.minutes)} planned`} className={cn('h-10 rounded-lg text-center tabular-nums', shade(d.load))}>{d.away ? 'Away' : d.load ? `${d.load}%` : '–'}</td>)}<td className="text-right font-semibold tabular-nums">{p.utilization == null ? '–' : `${p.utilization}%`}</td></tr>)}</tbody></table></div>
            </SectionCard>
            {w.vacancies.length > 0 && <SectionCard title="Vacant positions" description="Work for these goes to the person covering them"><ul className="divide-y">{w.vacancies.map((v) => { const cover = w.people.find((p) => p.id === v.backupPosition?.holder?.id); return <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span><span className="font-medium">{v.code}</span> {v.title}, {v.pod?.name ?? 'Shared'}</span><span className="text-[13px] text-subtle">{cover ? `${cover.name} covers, at ${cover.utilization ?? 0}%` : 'No one covers it'}</span></li>; })}</ul></SectionCard>}
          </div>
        )}
      </QueryView>
    </>
  );
}

export function AvailabilityPage() {
  useTitle('Availability');
  const can = useCan();
  const { employee } = useUser();
  const { options } = usePeople();
  const [params, set] = useListParams({ tab: 'leave' });
  const isLeave = params.tab === 'leave';
  const query = useGet(isLeave ? '/availability/leave' : '/delegations', { status: params.status, page: params.page });
  const { run, act, busy } = useSend();
  const [open, setOpen] = useState(null);
  const managesOthers = can('availability.approve');
  const decide = async (row, status) => {
    const r = await act(`${isLeave ? '/availability/leave' : '/delegations'}/${row.id}/decide`, { status });
    if (!r) return;
    if (r.affectedTasks) toast.warning(`Approved. ${plural(r.affectedTasks, 'task')} due in that time may need someone else.`);
    else if (r.problems?.length) toast.warning(`${plural(r.moved, 'task')} moved. Not moved: ${r.problems[0]}`);
    else toast.success(status === 'approved' ? `Approved${r.moved != null ? `, ${plural(r.moved, 'task')} moved` : ''}` : 'Rejected');
  };
  const buttons = (r) => <span className="flex justify-end gap-1">{managesOthers && r.status === 'pending' && (isLeave ? r.employee?.id : null) !== employee?.id && <><Button size="sm" disabled={busy} onClick={() => decide(r, 'approved')}><Check />Approve</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => decide(r, 'rejected')}><X />Reject</Button></>}{isLeave && ['pending', 'approved'].includes(r.status) && (r.employee?.id === employee?.id || managesOthers) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(`/availability/leave/${r.id}/cancel`, {}, { success: 'Request cancelled' })}>Cancel</Button>}</span>;
  const dates = (a, b) => `${day(a, { dateStyle: 'medium' })} – ${day(b, { dateStyle: 'medium' })}`;
  const columns = isLeave ? [col('who', 'Person', (r) => <span className="font-medium">{r.employee?.name}</span>), col('when', 'Dates', (r) => dates(r.from, r.to)), col('type', 'Type', (r) => (r.type === 'leave' ? 'Leave' : 'Unavailable')), col('reason', 'Reason', (r) => r.reason ?? ''), col('status', 'Status', (r) => <StatusBadge status={r.status} />), col('do', '', buttons)]
    : [col('from', 'From', (r) => <span className="font-medium">{r.from?.name}</span>), col('to', 'To', (r) => r.to?.name), col('when', 'Dates', (r) => dates(r.startDate, r.endDate)), col('reason', 'Reason', (r) => r.reason), col('moved', 'Tasks moved', (r) => r.movedTasks ?? ''), col('status', 'Status', (r) => <StatusBadge status={r.status} />), col('do', '', buttons)];
  const who = managesOthers ? [{ name: isLeave ? 'employee' : 'from', label: isLeave ? 'Person' : 'Whose work', type: 'select', options, required: true, wide: true }] : [];
  return (
    <>
      <PageHeader title="Availability" description="Time off, and handing work to someone else while away" actions={can('availability.edit') && <><Button variant="outline" onClick={() => { set({ tab: 'delegation' }); setOpen('delegation'); }}><Repeat2 />Hand over work</Button><Button onClick={() => { set({ tab: 'leave' }); setOpen('leave'); }}><CalendarPlus />Ask for time off</Button></>} />
      <Tabs label="Availability" tabs={[{ key: 'leave', label: 'Time off' }, { key: 'delegation', label: 'Handed-over work' }]} value={params.tab} onChange={(tab) => set({ tab, status: '' })} className="mb-4" />
      <Card><div className="border-b p-3"><FilterSelect label="Statuses" value={params.status} onChange={(status) => set({ status })} options={optionsOf('pending', 'approved', 'rejected', ...(isLeave ? ['cancelled'] : []))} /></div>
        <QueryView query={query}>{(rows, meta) => <DataTable label="Requests" columns={columns} rows={rows} meta={meta} onPage={(page) => set({ page })} empty={<EmptyState title="No requests yet" />} />}</QueryView></Card>
      <FormModal open={open === 'leave' || Boolean(params.new)} onClose={() => { setOpen(null); if (params.new) set({ new: '' }); }} title="Ask for time off" success="Request sent" submitLabel="Send request" values={{ type: 'leave', employee: employee?.id }} fields={[...who, { name: 'from', label: 'First day', type: 'date', required: true }, { name: 'to', label: 'Last day', type: 'date', required: true }, { name: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'leave', label: 'Leave' }, { value: 'unavailable', label: 'Unavailable' }] }, { name: 'reason', label: 'Reason', type: 'textarea', rows: 3 }]} onSubmit={(v) => run('/availability/leave', v)} />
      <FormModal open={open === 'delegation'} onClose={() => setOpen(null)} title="Hand over work" description="When approved, open tasks due in these dates move to the other person. They stay there afterwards." success="Request sent" submitLabel="Send request" values={{ from: employee?.id }} fields={[...who, { name: 'to', label: 'Who takes it', type: 'select', options, required: true, wide: true }, { name: 'startDate', label: 'First day', type: 'date', required: true }, { name: 'endDate', label: 'Last day', type: 'date', required: true }, { name: 'reason', label: 'Reason', type: 'textarea', rows: 3, required: true }]} onSubmit={(v) => run('/delegations', v)} />
    </>
  );
}
