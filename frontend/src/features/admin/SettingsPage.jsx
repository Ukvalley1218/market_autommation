import { CircleAlert, CircleCheck } from 'lucide-react';
import { toast } from 'sonner';
import { SectionCard } from '@/components/cards/Card';
import { QueryView } from '@/components/feedback/QueryView';
import { DataForm } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Details, Tabs } from '@/components/ui/Controls';
import { useGet, useListParams, useSend } from '@/hooks/useData';
import { WEEKDAYS } from '@/features/workflows/RecurringPage';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { ago, day, plural } from '@/utils/format';

// Browsers still list some zones under old names, so the current name for India is added.
const ZONES = [...new Set([...Intl.supportedValuesOf('timeZone'), 'Asia/Kolkata', 'UTC'])].sort().map((z) => ({ value: z, label: z.replaceAll('_', ' ') }));
const ROLES = [['assignee', 'The person doing the task'], ['checker', 'The checker'], ['manager', 'The project manager'], ['operations', 'Operations Director']].map(([value, label]) => ({ value, label }));
const whole = (name, label, rest) => ({ name, label, type: 'number', required: true, min: 1, ...rest });
const SECTIONS = {
  general: { title: 'Company', fields: [{ name: 'name', label: 'Company name', required: true, wide: true }, { name: 'timeZone', label: 'Time zone', type: 'select', options: ZONES, required: true }, whole('dailyCapacityMinutes', 'Minutes of work a day', { max: 1440, hint: 'Used for people without their own value.' }), { name: 'workingDays', label: 'Working days', type: 'multi', numeric: true, options: WEEKDAYS, required: true }, { name: 'requireStageSignOff', label: 'The project manager signs off each stage', hint: 'When on, the next stage opens only after sign-off.', type: 'checkbox' }], note: 'New dates use these settings. Dates already planned do not move.' },
  uploads: { title: 'File limits', nested: true, fields: [whole('maxFilesPerTask', 'Files per task', { max: 500 }), whole('maxFileMiB', 'Largest file (MB)', { max: 1024 }), whole('maxSvgMiB', 'Largest SVG (MB)', { max: 20 }), { name: 'allowOffice', label: 'Allow Word, Excel, PowerPoint and ZIP files', hint: 'They can carry harmful content. There is no virus scan.', type: 'checkbox' }] },
  escalation: { title: 'Alerts', nested: true, fields: [{ name: 'isActive', label: 'Send alerts when work is stuck', type: 'checkbox' }, whole('overdueDays', 'Days overdue before an alert'), whole('reviewHours', 'Hours in review before an alert'), whole('blockedDays', 'Days blocked before an alert'), whole('capacityPercent', 'Alert above this load (%)', { min: 50, max: 500 }), { name: 'recipients', label: 'Who is told', type: 'multi', options: ROLES }] },
  features: { title: 'Features', nested: true, fields: [{ name: 'automation', label: 'Automation rules', type: 'checkbox' }, { name: 'whatsapp', label: 'WhatsApp messages', hint: 'Connect WhatsApp in Integrations first.', type: 'checkbox' }, { name: 'webhooks', label: 'Webhooks', type: 'checkbox' }] },
};

function System() {
  const query = useGet('/settings/system', {}, { refetchInterval: 30_000 });
  return <QueryView query={query}>{(s) => <div className="grid items-start gap-4 lg:grid-cols-2"><SectionCard title="Health"><Details items={[['Database', s.database ? 'Connected' : 'Not connected'], ['Environment', s.environment], ['Running for', plural(Math.floor(s.uptimeSeconds / 3600), 'hour')], ['Messages waiting', s.messages.queued], ['Messages failed', s.messages.failed]]} /></SectionCard><SectionCard title="Scheduled jobs"><ul className="divide-y">{s.jobs.map((j) => <li key={j.name} className="flex items-start gap-3 py-2.5">{j.lastError ? <CircleAlert className="mt-0.5 size-4 text-danger" aria-hidden /> : <CircleCheck className="mt-0.5 size-4 text-success" aria-hidden />}<div><p className="font-medium">{j.name}</p><p className="text-[13px] text-subtle">{j.lastRunAt ? `Ran ${ago(j.lastRunAt)}` : 'Not run yet'}</p>{j.lastError && <p className="text-[13px] text-danger-text">{j.lastError}</p>}</div></li>)}</ul></SectionCard></div>}</QueryView>;
}

export default function SettingsPage() {
  useTitle('System settings');
  const can = useCan();
  const canEdit = can('settings.configure');
  const [params, set] = useListParams({ tab: 'general' });
  const query = useGet('/settings');
  const { run } = useSend();
  const section = SECTIONS[params.tab];
  return (
    <>
      <PageHeader title="System settings" description="Settings for the whole company" />
      <Tabs label="Settings" value={params.tab} onChange={(tab) => set({ tab, search: '', sort: '' })} className="mb-4" tabs={[...Object.entries(SECTIONS).map(([key, s]) => ({ key, label: s.title })), { key: 'holidays', label: 'Holidays' }, { key: 'system', label: 'System' }]} />
      {params.tab === 'system' && <System />}
      {params.tab === 'holidays' && <ResourcePage embedded title="Holidays" noun="holiday" path="/holidays" defaultSort="date" can={{ create: 'settings.configure', edit: 'settings.configure', remove: 'settings.configure' }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'date', label: 'Date', type: 'date', required: true }]} columns={[col('date', 'Date', (h) => day(h.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }), true), col('name', 'Holiday', (h) => h.name, true)]} />}
      {section && <QueryView query={query}>{(org) => <SectionCard title={section.title} description={section.note} className="max-w-3xl"><fieldset disabled={!canEdit}><DataForm key={`${params.tab}:${org.version}`} fields={section.fields} values={section.nested ? org[params.tab] : org} submitLabel="Save settings" onSubmit={async (v) => { await run('/settings', { ...(section.nested ? { [params.tab]: v } : v), version: org.version }, 'PATCH'); toast.success('Settings saved'); }} /></fieldset>{!canEdit && <p className="mt-3 text-[13px] text-subtle">You can see these settings but not change them.</p>}</SectionCard>}</QueryView>}
    </>
  );
}
