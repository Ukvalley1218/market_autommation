import { Bell, CheckCheck, RotateCw, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Pagination } from '@/components/tables/DataTable';
import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { FilterSelect } from '@/components/ui/Controls';
import { Pill, StatusBadge } from '@/components/ui/Display';
import { Checkbox } from '@/components/ui/Field';
import { FileList } from '@/features/documents/FileList';
import { FileUploader } from '@/features/documents/FileUploader';
import { useGet, useListParams, useOptions, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { dateTime, plural } from '@/utils/format';
import { optionsOf } from '@/utils/status';
import { NotificationText, useOpenNotification } from './NotificationText';

export function InboxPage() {
  useTitle('Inbox');
  const [params, set] = useListParams();
  const query = useGet('/notifications', { category: params.category, unread: params.unread, page: params.page });
  const { data: categories = [] } = useGet('/notifications/preferences');
  const { act, busy } = useSend();
  const open = useOpenNotification();
  return (
    <>
      <PageHeader title="Inbox" description={query.meta ? `${plural(query.meta.unread, 'unread message')}` : undefined} actions={<><Button variant="outline" asChild><Link to="/notifications"><Settings2 />Preferences</Link></Button><Button variant="outline" disabled={busy || !query.meta?.unread} onClick={() => act('/notifications/read-all', {}, { success: 'All marked as read' })}><CheckCheck />Mark all read</Button></>} />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3"><FilterSelect label="Categories" value={params.category} onChange={(category) => set({ category })} options={categories.map((c) => ({ value: c.key, label: c.label }))} /><Checkbox label="Unread only" checked={Boolean(params.unread)} onChange={(e) => set({ unread: e.target.checked ? 'true' : '' })} /></div>
        <QueryView query={query}>{(rows, meta) => (rows.length ? <><ul className="divide-y">{rows.map((n) => <li key={n.id} className="flex items-center"><div className="min-w-0 flex-1"><button type="button" onClick={() => open(n)} className="flex w-full items-start gap-3 px-5 py-3.5 text-left hover:bg-hover/60"><NotificationText item={n} label={categories.find((c) => c.key === n.category)?.label} /></button></div><Button variant="ghost" size="sm" className="mr-3" onClick={() => act(`/notifications/${n.id}/read`, { read: !n.readAt })}>{n.readAt ? 'Mark unread' : 'Mark read'}</Button></li>)}</ul><Pagination meta={meta} onPage={(page) => set({ page })} /></> : <EmptyState icon={Bell} title="You are up to date">News about your work appears here.</EmptyState>)}</QueryView>
      </Card>
    </>
  );
}

export function NotificationsPage() {
  useTitle('Notifications');
  const can = useCan();
  const query = useGet('/notifications/preferences');
  const templates = useGet(can('communication.view') && '/notification-templates');
  const { act, run } = useSend();
  const [editing, setEditing] = useState(null);
  const change = (list, key, values) => act('/notifications/preferences', { preferences: list.map(({ key: k, inApp, email }) => ({ key: k, inApp, email, ...(k === key && values) })) }, { method: 'PUT' });
  return (
    <>
      <PageHeader title="Notifications" description="What reaches you, and how" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="Your preferences" description="Saved as you change them"><QueryView query={query}>{(list) => <table className="w-full"><thead><tr className="text-left text-[13px] text-subtle"><th scope="col" className="pb-2 font-medium">About</th><th scope="col" className="pb-2 font-medium">In the app</th><th scope="col" className="pb-2 font-medium">Email</th></tr></thead><tbody>{list.map((c) => <tr key={c.key} className="border-t"><th scope="row" className="py-1 text-left font-normal">{c.label}</th>{['inApp', 'email'].map((k) => <td key={k}><label className="grid size-11 place-items-center"><input type="checkbox" checked={c[k]} aria-label={`${c.label}, ${k === 'inApp' ? 'in the app' : 'email'}`} onChange={(e) => change(list, c.key, { [k]: e.target.checked })} className="size-4.5 accent-[var(--primary)]" /></label></td>)}</tr>)}</tbody></table>}</QueryView></SectionCard>
        {can('communication.view') && <SectionCard title="Message templates" description="The wording of emails the system sends"><QueryView query={templates}>{(list) => <ul className="divide-y">{list.map((t) => <li key={t.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="font-medium">{t.name}</p><p className="truncate text-[13px] text-subtle">{t.subject}</p></div>{can('communication.configure') && <Button size="sm" variant="outline" onClick={() => setEditing(t)}>Edit</Button>}</li>)}</ul>}</QueryView></SectionCard>}
      </div>
      <FormModal open={Boolean(editing)} onClose={() => setEditing(null)} wide title={editing?.name ?? ''} description={editing && `Placeholders: ${editing.variables.map((v) => `{{${v}}}`).join(', ')}`} values={editing ?? {}} success="Template saved" submitLabel="Save template" fields={[{ name: 'subject', label: 'Subject', required: true, wide: true }, { name: 'body', label: 'Message', type: 'textarea', rows: 10, required: true }]} onSubmit={(v) => run(`/notification-templates/${editing.id}`, { ...v, version: editing.version }, 'PATCH')} />
    </>
  );
}

export function CommunicationsPage() {
  const can = useCan();
  const { act, busy } = useSend();
  return (
    <ResourcePage title="Communication history" noun="message" description="Emails, WhatsApp messages and webhooks the system sent" path="/communications"
      filters={[{ name: 'channel', label: 'Channels', options: [{ value: 'email', label: 'Email' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'webhook', label: 'Webhook' }] }, { name: 'status', label: 'Statuses', options: optionsOf('queued', 'sending', 'sent', 'failed') }]}
      rowActions={(m) => m.status === 'failed' && can('communication.configure') && <Button size="sm" variant="outline" disabled={busy} onClick={() => act(`/communications/${m.id}/retry`, {}, { success: 'Queued again' })}><RotateCw />Retry</Button>}
      columns={[col('to', 'To', (m) => <div><p className="font-medium break-all">{m.to}</p><p className="text-[13px] text-subtle">{m.subject ?? m.text}</p></div>), col('channel', 'Channel', (m) => ({ email: 'Email', whatsapp: 'WhatsApp', webhook: 'Webhook' })[m.channel]), col('createdAt', 'Created', (m) => dateTime(m.createdAt), true), col('attempts', 'Tries', (m) => m.attempts), col('status', 'Status', (m) => <div><StatusBadge status={m.status} />{m.error && <p className="mt-1 max-w-64 text-xs text-danger-text">{m.error}</p>}</div>)]} />
  );
}

const CATEGORIES = [['general', 'General'], ['brief', 'Brief'], ['evidence', 'Evidence'], ['creative', 'Creative'], ['report', 'Report'], ['contract', 'Contract'], ['meeting', 'Meeting']].map(([value, label]) => ({ value, label }));
export function DocumentsPage() {
  const can = useCan();
  const projects = useOptions(can('projects.view') ? '/projects' : null), clients = useOptions(can('clients.view') ? '/clients' : null, (c) => c.companyName);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState({ project: '', client: '', category: 'general' });
  const details = Object.fromEntries(Object.entries(target).filter(([, v]) => v));
  const place = (f) => (f.task ? <Link to={`/tasks/${f.task.id}`} className="hover:underline">{f.task.title}</Link> : f.project ? <Link to={`/projects/${f.project.id}?tab=files`} className="hover:underline">{f.project.name}</Link> : f.client?.companyName ?? 'Company');
  return (
    <ResourcePage title="Documents" noun="document" description="Every file you can open, across projects and clients" path="/attachments" defaultSort="-createdAt" actions={can('documents.create') && <Button onClick={() => setAdding(!adding)}>{adding ? 'Close upload' : 'Upload files'}</Button>}
      headerExtra={adding && <SectionCard title="Upload files" className="mb-4"><div className="mb-4 flex flex-wrap gap-2"><FilterSelect label="Project" all="No project" value={target.project} onChange={(project) => setTarget({ ...target, project })} options={projects} /><FilterSelect label="Client" all="No client" value={target.client} onChange={(client) => setTarget({ ...target, client })} options={clients} /><FilterSelect label="Type" all={null} value={target.category} onChange={(category) => setTarget({ ...target, category })} options={CATEGORIES} /></div><FileUploader details={details} /></SectionCard>}
      filters={[{ name: 'category', label: 'Types', options: CATEGORIES }, { name: 'project', label: 'Projects', options: projects }, { name: 'client', label: 'Clients', options: clients }]}
      columns={[col('name', 'File', (f) => <div className="w-full min-w-0 md:min-w-96"><FileList files={[f]} /></div>, true), col('place', 'Belongs to', place), col('category', 'Type', (f) => <Pill>{CATEGORIES.find((c) => c.value === f.category)?.label}</Pill>), col('createdAt', 'Added', (f) => dateTime(f.createdAt), true)]} />
  );
}
