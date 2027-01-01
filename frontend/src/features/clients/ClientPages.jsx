import { ArrowRightLeft, Check } from 'lucide-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col, linkCell, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { Details, Tabs } from '@/components/ui/Controls';
import { Pill, StatusBadge } from '@/components/ui/Display';
import { FileList } from '@/features/documents/FileList';
import { FileUploader } from '@/features/documents/FileUploader';
import { ApprovalsList } from '@/features/meetings/ApprovalsPage';
import { MeetingsList } from '@/features/meetings/MeetingsPage';
import { ProjectGrid } from '@/features/projects/ProjectGrid';
import { useBasics, useGet, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan, useUser } from '@/stores/auth';
import { dateTime, day } from '@/utils/format';
import { optionsOf } from '@/utils/status';

const CLIENT_STATUS = optionsOf('onboarding', 'active', 'on_hold', 'archived');
/** People who hold a project manager position. The API checks this again. */
export const useManagers = () => usePeople().people.filter((p) => p.designation === 'Project Manager').map((p) => ({ value: p.id, label: p.name }));

const clientFields = [
  { name: 'companyName', label: 'Company name', required: true, wide: true }, { name: 'industry', label: 'Industry' }, { name: 'status', label: 'Status', type: 'select', options: CLIENT_STATUS, required: true },
  { name: 'contactPerson', label: 'Contact person' }, { name: 'email', label: 'Contact email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'website', label: 'Website', type: 'url' }, { name: 'onboardingDate', label: 'Onboarding date', type: 'date', empty: '' },
  { name: 'services', label: 'Services', type: 'tags' }, { name: 'address', label: 'Address', type: 'textarea', rows: 2 }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
  { name: 'weeklyReport', label: 'Send the weekly progress email to the client', hint: 'Goes to the contact email every Monday.', type: 'checkbox' },
];

export function ClientsPage() {
  const industries = (useGet('/clients/options/industries').data ?? []).map((i) => ({ value: i, label: i }));
  return (
    <ResourcePage title="Clients" noun="client" description="Companies you work for" path="/clients" wide fields={clientFields} toForm={(c) => ({ status: 'onboarding', ...c })} can={{ create: 'clients.create', edit: 'clients.edit' }} defaultSort="companyName"
      filters={[{ name: 'status', label: 'Statuses', options: CLIENT_STATUS }, { name: 'industry', label: 'Industries', options: industries }]}
      columns={[
        col('companyName', 'Client', (c) => linkCell(`/clients/${c.id}`, c.companyName, c.code), true), col('industry', 'Industry', (c) => c.industry ?? ''), col('manager', 'Project manager', (c) => c.projectManager?.name ?? <span className="text-subtle">Not handed over</span>),
        /* PODS OFF: col('pod', 'Pod', (c) => c.pod?.name ?? ''), */ col('contact', 'Contact', (c) => c.contactPerson ?? ''), col('status', 'Status', (c) => <StatusBadge status={c.status} />),
      ]} />
  );
}

function Handover({ client }) {
  const can = useCan();
  const { employee } = useUser();
  const { act, run, busy } = useSend();
  const [open, setOpen] = useState(false);
  const query = useGet(can('handovers.view') && '/handovers', { client: client.id });
  const managers = useManagers();
  // PODS OFF: const pods = useOptions(can('pods.view') ? '/pods' : null);
  const waiting = query.data?.some((h) => h.status === 'handed_over');
  if (!can('handovers.view')) return <EmptyState title="You cannot see handovers" />;
  return (
    <QueryView query={query}>
      {(list) => (
        <div className="space-y-4">
          {can('handovers.create') && !waiting && <Button onClick={() => setOpen(true)}><ArrowRightLeft />Hand over to a project manager</Button>}
          {!list.length && <EmptyState icon={ArrowRightLeft} title="Not handed over yet">The Operations Director hands the client to a project manager.</EmptyState>}
          {list.map((h) => (
            <article key={h.id} className="rounded-[14px] border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{h.operationsDirector?.name} to {h.projectManager?.name}{/* PODS OFF: , {h.pod?.name} */}</p><StatusBadge status={h.status} /></div>
              <p className="text-[13px] text-subtle">{dateTime(h.handedOverAt)}{h.acknowledgedAt && `, acknowledged ${dateTime(h.acknowledgedAt)}`}</p>
              {h.services.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{h.services.map((s) => <Pill key={s}>{s}</Pill>)}</div>}
              {h.notes && <p className="mt-3 whitespace-pre-wrap">{h.notes}</p>}
              {h.requiredDocuments.length > 0 && <div className="mt-3"><p className="text-[13px] text-subtle">Documents needed</p><ul className="list-disc pl-5">{h.requiredDocuments.map((d) => <li key={d.name}>{d.name}</li>)}</ul></div>}
              {h.pendingActivities.length > 0 && <div className="mt-3"><p className="text-[13px] text-subtle">Still to do</p><ul className="list-disc pl-5">{h.pendingActivities.map((d) => <li key={d}>{d}</li>)}</ul></div>}
              {h.status === 'handed_over' && h.projectManager?.id === employee?.id && <Button className="mt-4" busy={busy} onClick={() => act(`/handovers/${h.id}/acknowledge`, {}, { success: 'Handover acknowledged' })}><Check />Acknowledge</Button>}
            </article>
          ))}
          <FormModal open={open} onClose={() => setOpen(false)} wide title={`Hand over ${client.companyName}`} submitLabel="Hand over" success="Client handed over" values={{ services: client.services }}
            fields={[{ name: 'projectManager', label: 'Project manager', type: 'select', options: managers, required: true }, /* PODS OFF: { name: 'pod', label: 'Pod', type: 'select', options: pods, required: true }, */ { name: 'services', label: 'Services', type: 'tags' }, { name: 'notes', label: 'Notes', type: 'textarea' }, { name: 'requiredDocuments', label: 'Documents needed', type: 'lines', rows: 3 }, { name: 'pendingActivities', label: 'Still to do', type: 'lines', rows: 3 }]}
            onSubmit={(v) => run('/handovers', { ...v, client: client.id, requiredDocuments: v.requiredDocuments.map((name) => ({ name })) })} />
        </div>
      )}
    </QueryView>
  );
}

/** Files of a client, project or employee, with upload where it makes sense. */
export function FilesTab({ filter, details, context }) {
  const can = useCan();
  const query = useGet('/attachments', { ...filter, pageSize: 100 });
  return (
    <SectionCard title="Files">
      {details && can('documents.create') && <div className="mb-4"><FileUploader details={details} /></div>}
      <QueryView query={query}>{(files) => (files.length ? <FileList files={files} context={context} /> : <EmptyState title="No files yet" />)}</QueryView>
    </SectionCard>
  );
}

export function ClientPage() {
  const { id } = useParams();
  const can = useCan();
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') ?? 'overview';
  const query = useGet(`/clients/${id}`);
  const history = useGet(tab === 'activity' && `/clients/${id}/history`);
  const zone = useBasics()?.timeZone;
  const { run } = useSend();
  const [editing, setEditing] = useState(false);
  useTitle(query.data?.companyName ?? 'Client');
  const tabs = [['overview', 'Overview'], ['projects', 'Projects', 'projects.view'], ['onboarding', 'Onboarding', 'handovers.view'], ['files', 'Documents', 'documents.view'], ['meetings', 'Meetings', 'meetings.view'], ['approvals', 'Approvals', 'approvals.view'], ['activity', 'Activity']].filter(([, , p]) => can(p)).map(([key, label]) => ({ key, label }));
  return (
    <QueryView query={query}>
      {(c) => (
        <>
          <PageHeader back={{ to: '/clients', label: 'Clients' }} title={c.companyName} badge={<StatusBadge status={c.status} />} description={[c.code, c.industry].filter(Boolean).join(' · ')} actions={can('clients.edit') && <Button variant="outline" onClick={() => setEditing(true)}>Edit client</Button>} />
          <Tabs label="Client sections" tabs={tabs} value={tab} onChange={(t) => setSearch({ tab: t }, { replace: true })} className="mb-4" />
          {tab === 'overview' && <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Company"><Details items={[['Contact person', c.contactPerson], ['Email', c.email && <a className="underline" href={`mailto:${c.email}`}>{c.email}</a>], ['Phone', c.phone && <a className="underline" href={`tel:${c.phone}`}>{c.phone}</a>], ['Website', c.website && <a className="underline" href={c.website} target="_blank" rel="noreferrer">{c.website}</a>], ['Address', c.address], ['Onboarding date', c.onboardingDate && day(c.onboardingDate, { dateStyle: 'medium' })]]} /></SectionCard>
            <SectionCard title="Delivery"><Details items={[['Project manager', c.projectManager?.name], /* PODS OFF: ['Pod', c.pod?.name], */ ['Services', c.services?.length > 0 && <span className="flex flex-wrap gap-1.5">{c.services.map((s) => <Pill key={s}>{s}</Pill>)}</span>], ['Weekly progress email', c.weeklyReport ? 'On' : 'Off'], ['Notes', c.notes && <span className="whitespace-pre-wrap">{c.notes}</span>]]} /></SectionCard>
          </div>}
          {tab === 'projects' && <ProjectGrid filter={{ client: id }} />}
          {tab === 'onboarding' && <SectionCard title="Handover history"><Handover client={c} /></SectionCard>}
          {tab === 'files' && <FilesTab filter={{ client: id }} details={{ client: id }} />}
          {tab === 'meetings' && <MeetingsList fixed={{ client: id }} />}
          {tab === 'approvals' && <ApprovalsList client={id} />}
          {tab === 'activity' && <SectionCard title="Activity"><QueryView query={history}>{(rows) => (rows.length ? <ol className="space-y-3">{rows.map((r) => <li key={r.id} className="text-[13px]"><span className="font-medium">{r.actor?.name ?? 'The system'}</span> {r.action.split('.').at(-1).replaceAll('_', ' ')} <span className="text-subtle">{dateTime(r.createdAt, zone)}</span></li>)}</ol> : <EmptyState title="No changes recorded yet" />)}</QueryView></SectionCard>}
          <FormModal open={editing} onClose={() => setEditing(false)} wide title="Edit client" fields={clientFields} values={c} success="Client saved" submitLabel="Save changes" onSubmit={(v) => run(`/clients/${id}`, { ...v, version: c.version }, 'PATCH')} />
        </>
      )}
    </QueryView>
  );
}
