import { Briefcase, HardDrive, Mail, MessageCircle, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { SectionCard } from '@/components/cards/Card';
import { QueryView } from '@/components/feedback/QueryView';
import { DataForm } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { Pill, StatusBadge } from '@/components/ui/Display';
import { useGet, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';

function Service({ icon: Icon, title, state, children }) {
  return <li className="flex items-start gap-3 rounded-card border bg-card p-4"><span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-primary-soft text-primary-text"><Icon className="size-5" aria-hidden /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{title}</h2><Pill>{state}</Pill></div><div className="mt-1 text-[13px] text-on-canvas">{children}</div></div></li>;
}

export default function IntegrationsPage() {
  useTitle('Integrations');
  const can = useCan();
  const canEdit = can('integrations.configure');
  const query = useGet('/integrations');
  const { run, act, busy } = useSend();
  return (
    <>
      <PageHeader title="Integrations" description="Services outside this system" />
      <QueryView query={query}>
        {(x) => (
          <div className="space-y-4">
            <ul className="grid gap-4 md:grid-cols-2">
              <Service icon={Mail} title="Email" state={x.email.isConnected ? 'Connected' : 'Not connected'}><p>{x.email.isConnected ? `Sent from ${x.email.from}.` : 'No mail server is set. Messages are written to a folder on the server instead.'}</p>{canEdit && <Button size="sm" variant="outline" className="mt-2" disabled={busy} onClick={() => act('/integrations/email/test', {}, { success: (r) => `Test email queued for ${r.to}` })}>Send me a test email</Button>}</Service>
              <Service icon={HardDrive} title="File storage" state={x.storage.kind === 's3' ? 'S3' : 'This server'}><p>Set in the server’s environment file.</p></Service>
              <Service icon={Timer} title="Background jobs" state={x.jobs.kind}><p>Reminders, recurring tasks and message delivery.</p></Service>
              <Service icon={Briefcase} title="CRM and other tools" state="By webhook"><p>Add a webhook below, then an automation rule that calls it.</p></Service>
            </ul>
            <SectionCard title="WhatsApp Business" description="Uses Meta’s Cloud API and one approved template with a single text variable." action={<StatusBadge status={x.whatsapp.isActive ? 'active' : 'inactive'} />}>
              <div className="flex gap-4"><MessageCircle className="mt-1 hidden size-5 text-subtle sm:block" aria-hidden /><fieldset disabled={!canEdit} className="min-w-0 flex-1"><DataForm key={JSON.stringify(x.whatsapp)} submitLabel="Save WhatsApp settings" values={x.whatsapp} onSubmit={async (v) => { await run('/integrations/whatsapp', v, 'PUT'); toast.success('WhatsApp settings saved'); }} fields={[{ name: 'phoneNumberId', label: 'Phone number ID', required: true }, { name: 'templateName', label: 'Template name', required: true }, { name: 'language', label: 'Template language', required: true, hint: 'Such as en or en_GB.' }, { name: 'token', label: 'Access token', type: 'password', hint: x.whatsapp.hasToken ? 'A token is saved. Leave empty to keep it.' : 'Stored encrypted and never shown again.' }, { name: 'isActive', label: 'Use WhatsApp', hint: 'Also turn it on in System settings, Features.', type: 'checkbox' }]} /></fieldset></div>
            </SectionCard>
            <section><h2 className="mb-3 font-display text-lg font-semibold">Webhooks</h2>
              <ResourcePage embedded title="Webhooks" noun="webhook" path="/integrations/webhooks" can={{ create: 'integrations.configure', edit: 'integrations.configure', remove: 'integrations.configure' }} toForm={(w) => ({ isActive: true, ...w })}
                fields={[{ name: 'name', label: 'Name', required: true }, { name: 'url', label: 'Address', type: 'url', required: true, hint: 'Must start with https://' }, { name: 'secret', label: 'Signing secret', type: 'password', wide: true, hint: 'At least 16 characters. The receiver uses it to check that a message is genuine. When editing, leave empty to keep the old one.' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]}
                columns={[col('name', 'Webhook', (w) => <div className="min-w-0"><p className="font-medium">{w.name}</p><p className="text-[13px] break-all text-subtle">{w.url}</p></div>, true), col('active', 'Status', (w) => <StatusBadge status={w.isActive ? 'active' : 'inactive'} />)]} /></section>
          </div>
        )}
      </QueryView>
    </>
  );
}
