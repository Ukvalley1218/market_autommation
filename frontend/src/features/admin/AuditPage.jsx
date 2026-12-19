import { useState } from 'react';
import { Card } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { col } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput } from '@/components/ui/Controls';
import { inputClass } from '@/components/ui/Field';
import { DetailDrawer } from '@/components/ui/Overlay';
import { useBasics, useGet, useListParams } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { dateTime } from '@/utils/format';

const words = (t) => { const s = t.replaceAll('_', ' ').replaceAll('.', ': '); return s[0].toUpperCase() + s.slice(1); };
const Values = ({ title, value }) => value && Object.keys(value).length > 0 && <section><h3 className="mb-1 font-semibold">{title}</h3><dl className="divide-y rounded-control border text-[13px]">{Object.entries(value).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => <div key={k} className="grid gap-x-3 px-3 py-2 sm:grid-cols-[140px_1fr]"><dt className="text-subtle">{words(k)}</dt><dd className="break-words whitespace-pre-wrap">{typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v)}</dd></div>)}</dl></section>;

export default function AuditPage() {
  useTitle('Audit logs');
  const [params, set] = useListParams();
  const query = useGet('/audit-logs', params);
  const { data: people = [] } = useGet('/people/users');
  const zone = useBasics()?.timeZone;
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHeader title="Audit logs" description="Who changed what, and when. Entries cannot be changed or removed." />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3"><SearchInput value={params.search} onChange={(search) => set({ search })} label="Search actions" /><FilterSelect label="Areas" value={params.module} onChange={(module) => set({ module })} options={(query.meta?.modules ?? []).map((m) => ({ value: m, label: words(m) }))} /><FilterSelect label="People" value={params.actor} onChange={(actor) => set({ actor })} options={people.map((p) => ({ value: p.id, label: p.name }))} />{[['from', 'From date'], ['to', 'To date']].map(([k, label]) => <input key={k} type="date" aria-label={label} value={params[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} className={`${inputClass} h-10 w-40`} />)}</div>
        <QueryView query={query}>{(rows, meta) => <DataTable label="Audit logs" rows={rows} meta={meta} onPage={(page) => set({ page })} empty={<EmptyState title="Nothing matches" />} columns={[col('at', 'When', (r) => dateTime(r.createdAt, zone)), col('who', 'Who', (r) => r.actor?.name ?? 'System'), col('what', 'Action', (r) => <span className="font-medium">{words(r.action)}</span>), col('reason', 'Reason', (r) => r.reason ?? ''), col('open', '', (r) => <Button size="sm" variant="ghost" onClick={() => setOpen(r)}>Details</Button>)]} />}</QueryView>
      </Card>
      <DetailDrawer open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)} title={open ? words(open.action) : ''} description={open && `${open.actor?.name ?? 'System'}, ${dateTime(open.createdAt, zone)}`}>{open && <div className="space-y-5 p-5">{open.reason && <p>{open.reason}</p>}<Values title="Before" value={open.before} /><Values title="After" value={open.after} />{open.requestId && <p className="text-xs break-all text-subtle">Request {open.requestId}</p>}</div>}</DetailDrawer>
    </>
  );
}
