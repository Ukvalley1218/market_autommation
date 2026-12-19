import { useState } from 'react';
import { FormModal } from '@/components/forms/FormModal';
import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Display';
import { DetailDrawer } from '@/components/ui/Overlay';
import { useGet, useOptions, useSend } from '@/hooks/useData';
import { useCan } from '@/stores/auth';
import { dateTime, day } from '@/utils/format';
import { optionsOf, statusOf } from '@/utils/status';

const KINDS = { strategy: 'Strategy', brand: 'Brand', creative: 'Creative', content_plan: 'Content plan', website: 'Website', campaign: 'Campaign', go_live: 'Go-live', other: 'Other' };
const NEXT = { draft: [['pending', 'Ask for approval'], ['cancelled', 'Cancel']], pending: [['approved', 'Client approved'], ['changes_requested', 'Client asked for changes'], ['rejected', 'Client rejected'], ['cancelled', 'Cancel']], changes_requested: [['pending', 'Ask again'], ['cancelled', 'Cancel']] };
const NEEDS = { approved: 'approvals.approve', changes_requested: 'approvals.reject', rejected: 'approvals.reject', pending: 'approvals.create', cancelled: 'approvals.create' };

function ApprovalDetail({ id }) {
  const { data: a } = useGet(`/approvals/${id}`);
  const can = useCan();
  const { run, act, busy } = useSend();
  const [asking, setAsking] = useState(null);
  if (!a) return null;
  const choose = (status) => (['pending', 'cancelled'].includes(status) ? act(`/approvals/${id}/status`, { status }, { success: 'Saved' }) : setAsking(status));
  return (
    <div className="space-y-5 p-5">
      <StatusBadge status={a.status} />
      {a.description && <p className="whitespace-pre-wrap">{a.description}</p>}
      <div className="flex flex-wrap gap-2">{(NEXT[a.status] ?? []).filter(([s]) => can(NEEDS[s])).map(([s, label]) => <Button key={s} size="sm" variant={['approved', 'pending'].includes(s) ? 'primary' : 'outline'} disabled={busy} onClick={() => choose(s)}>{label}</Button>)}</div>
      <section><h3 className="mb-2 font-semibold">History</h3>{a.history.length ? <ol className="space-y-3">{a.history.toReversed().map((h) => <li key={h.at} className="text-[13px]"><p><span className="font-medium">{statusOf(h.status).label}</span> <span className="text-subtle">{h.by?.name}, {dateTime(h.at)}</span></p>{h.comment && <p className="mt-0.5 rounded-lg bg-hover px-2.5 py-1.5">{h.comment}</p>}</li>)}</ol> : <p className="text-[13px] text-subtle">Nothing has been sent yet.</p>}</section>
      <FormModal open={Boolean(asking)} onClose={() => setAsking(null)} title={asking ? NEXT.pending.find(([s]) => s === asking)[1] : ''} submitLabel="Record decision" success="Decision recorded" fields={[{ name: 'comment', label: 'What the client said', type: 'textarea', required: asking !== 'approved' }]} onSubmit={(v) => run(`/approvals/${id}/status`, { status: asking, ...v })} />
    </div>
  );
}

export function ApprovalsList({ project, client, embedded = true }) {
  const [open, setOpen] = useState(null);
  const projects = useOptions(project ? null : '/projects', undefined, { pageSize: 100, ...(client && { client }) });
  const statuses = optionsOf('draft', 'pending', 'approved', 'changes_requested', 'rejected', 'cancelled');
  const only = project ?? (client && projects.length === 1 ? projects[0].value : undefined);
  return (
    <>
      <ResourcePage embedded={embedded} title="Client approvals" noun="approval request" description="What clients were asked to approve, and what they decided" path="/approvals" fixed={only ? { project: only } : {}} can={{ create: 'approvals.create', edit: 'approvals.create' }} canEditRow={(a) => ['draft', 'changes_requested'].includes(a.status)}
        filters={[{ name: 'status', label: 'Statuses', options: statuses }, ...(project || only ? [] : [{ name: 'project', label: 'Projects', options: projects }])]}
        fields={[{ name: 'title', label: 'Title', required: true, wide: true }, ...(only ? [] : [{ name: 'project', label: 'Project', type: 'select', options: projects, required: true }]), { name: 'kind', label: 'Type', type: 'select', required: true, options: Object.entries(KINDS).map(([value, label]) => ({ value, label })) }, { name: 'approver', label: 'Who decides at the client', required: true }, { name: 'dueDate', label: 'Answer needed by', type: 'date', empty: '' }, { name: 'description', label: 'What they should approve', type: 'textarea' }]}
        toForm={(a) => ({ kind: 'other', ...a })}
        columns={[col('title', 'Request', (a) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(a)}>{a.title}</button>, true), col('project', 'Project', (a) => a.project?.name), col('kind', 'Type', (a) => KINDS[a.kind]), col('approver', 'Decides', (a) => a.approver), col('dueDate', 'Answer by', (a) => (a.dueDate ? day(a.dueDate) : ''), true), col('status', 'Status', (a) => <StatusBadge status={a.status} />)]} />
      <DetailDrawer open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)} title={open?.title ?? ''} description={open && `${open.project?.name} · ${KINDS[open.kind]}`}>{open && <ApprovalDetail id={open.id} />}</DetailDrawer>
    </>
  );
}
export default function ApprovalsPage() { return <ApprovalsList embedded={false} />; }
