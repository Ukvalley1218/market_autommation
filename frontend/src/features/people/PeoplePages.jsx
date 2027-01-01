import { Download, FileUp, LayoutGrid, List, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { col, linkCell, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { Details, Tabs, ViewSwitch } from '@/components/ui/Controls';
import { Avatar, Pill, ProgressBar, StatusBadge } from '@/components/ui/Display';
import { Modal } from '@/components/ui/Overlay';
import { FilesTab } from '@/features/clients/ClientPages';
import { History } from '@/features/work/TaskPanel';
import { TaskViews } from '@/features/work/WorkPages';
import { useGet, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { download } from '@/services/api';
import { useCan } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { day, hours, plural } from '@/utils/format';
import { optionsOf } from '@/utils/status';

const useEmployeeFields = () => {
  const can = useCan();
  const departments = useOptions(can('departments.view') ? '/departments' : null);
  const mayAssign = can('pods.view') && can('pods.assign');
  const seats = useGet(mayAssign && '/positions', { pageSize: 100 }).data ?? [];
  const seatOption = (p) => ({ value: p.id, label: `${p.code} · ${p.title}` }); // PODS OFF: ${p.pod?.name ? ` (${p.pod.name})` : ''}
  /** Offers vacant positions and the one this person already holds. */
  const position = (e) => ({ name: 'position', label: 'Position', type: 'select', empty: null, placeholder: 'No position', hint: 'Only vacant positions are listed. The department follows the position.', options: [...(e.position ? [seatOption(seats.find((p) => p.id === e.position.id) ?? e.position)] : []), ...seats.filter((p) => !p.holder && p.id !== e.position?.id).map(seatOption)] });
  return (e) => [{ name: 'name', label: 'Name', required: true }, ...(mayAssign && e.employmentStatus !== 'inactive' ? [position(e)] : []), { name: 'department', label: 'Department', type: 'select', options: departments }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'joiningDate', label: 'Joining date', type: 'date', empty: '' }, { name: 'dailyCapacityMinutes', label: 'Minutes of work a day', type: 'number', min: 0, max: 1440, hint: 'Empty uses the company setting.' }, { name: 'skills', label: 'Skills', type: 'tags' }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 }];
};

function ImportModal({ open, onClose }) {
  const { run, busy } = useSend();
  const [csv, setCsv] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const send = async (text, commit) => {
    try {
      const result = await run('/employees/import', { csv: text, commit });
      if (commit) { toast.success(`${plural(result.imported, 'employee')} added`); close(); } else setReport(result);
      setError(null);
    } catch (err) { setError(err.message); setReport(null); }
  };
  const close = () => { setCsv(''); setReport(null); setError(null); onClose(); };
  const bad = report?.rows.filter((r) => r.problems.length) ?? [];
  return (
    <Modal open={open} onOpenChange={(o) => !o && close()} wide title="Import employees" description="Use a CSV file. In Excel, choose Save As, then CSV UTF-8. Columns: name, email, phone, joiningDate, department, position, skills.">
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="block w-full rounded-control border p-2" onChange={async (e) => { const text = await e.target.files[0]?.text(); if (text) { setCsv(text); send(text, false); } }} />
      {error && <p role="alert" className="mt-3 text-danger-text">{error}</p>}
      {report && <div className="mt-4"><p className="font-medium">{report.isValid ? `${plural(report.rows.length, 'row')} ready to import.` : `${plural(bad.length, 'row')} to fix. Nothing has been saved.`}</p><ul className="mt-2 max-h-64 divide-y overflow-y-auto text-[13px]">{(bad.length ? bad : report.rows).map((r) => <li key={r.line} className="py-2"><span className="text-subtle">Line {r.line}</span> {r.name || '(no name)'}{r.position && `, ${r.position}`}{r.problems.map((p) => <p key={p} className="text-danger-text">{p}</p>)}</li>)}</ul></div>}
      <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={close}>Cancel</Button><Button busy={busy} disabled={!report?.isValid} onClick={() => send(csv, true)}>Import</Button></div>
    </Modal>
  );
}

const Load = ({ value }) => (value == null ? <span className="text-subtle">Away</span> : <span className="flex min-w-28 items-center gap-2"><ProgressBar value={value} label="Utilization" tone={value > 100 ? 'bg-danger-solid' : 'bg-chart'} className="flex-1" /><span className={cn('w-10 text-right tabular-nums', value > 100 && 'font-semibold text-danger-text')}>{value}%</span></span>);

function Cards() {
  const query = useGet('/employees/cards');
  return <QueryView query={query}>{(people) => <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{people.map((p) => <Link key={p.id} to={`/employees/${p.id}`} className="rounded-card border bg-card p-4 hover:border-primary/50"><div className="flex items-start gap-3"><Avatar name={p.name} className="size-11" /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="truncate text-[13px] text-subtle">{p.designation ?? 'No position'}</p></div></div><div className="mt-3 flex flex-wrap gap-1.5"><StatusBadge status={p.availability} />{/* PODS OFF: <Pill>{p.pod ?? 'Shared'}</Pill> */}</div><dl className="my-3 grid grid-cols-3 gap-2 text-center">{[['Projects', p.projects], ['Tasks', p.tasks], ['Reviews', p.reviews]].map(([k, v]) => <div key={k} className="rounded-lg bg-hover py-1.5"><dd className="font-semibold tabular-nums">{v}</dd><dt className="text-xs text-subtle">{k}</dt></div>)}</dl><Load value={p.utilization} /></Link>)}</div>}</QueryView>;
}

export function EmployeesPage() {
  const can = useCan();
  const [search, setSearch] = useSearchParams();
  const view = search.get('view') ?? 'list';
  const [importing, setImporting] = useState(false);
  const fields = useEmployeeFields();
  const departments = useOptions(can('departments.view') ? '/departments' : null);
  // PODS OFF: const pods = useOptions(can('pods.view') ? '/pods' : null);
  const tools = <>
    <ViewSwitch views={[{ key: 'list', label: 'Table', icon: List }, { key: 'cards', label: 'Cards', icon: LayoutGrid }]} value={view} onChange={(v) => setSearch({ view: v })} />
    {can('employees.export') && <Button variant="outline" onClick={() => download('/employees/export').catch((e) => toast.error(e.message))}><Download />Export</Button>}
    {can('employees.import') && <Button variant="outline" onClick={() => setImporting(true)}><FileUp />Import</Button>}
  </>;
  if (view === 'cards') return <><PageHeader title="Employees" description="Active people and their work for the next 5 days" actions={tools} /><Cards /><ImportModal open={importing} onClose={() => setImporting(false)} /></>;
  return (
    <ResourcePage title="Employees" noun="employee" description="Everyone who does, checks or manages work" path="/employees" wide actions={tools} fields={fields} can={{ create: 'employees.create', edit: 'employees.edit' }} defaultSort="name"
      filters={[{ name: 'department', label: 'Departments', options: departments }, /* PODS OFF: { name: 'pod', label: 'Pods', options: pods }, */ { name: 'employmentStatus', label: 'Employment', all: 'Active and inactive', options: optionsOf('active', 'inactive') }, { name: 'availability', label: 'Availability', all: 'Any availability', options: optionsOf('available', 'on_leave', 'unavailable') }]}
      columns={[col('name', 'Employee', (e) => <span className="flex items-center gap-3"><Avatar name={e.name} />{linkCell(`/employees/${e.id}`, e.name, e.code)}</span>, true), col('designation', 'Position', (e) => e.position?.title ?? (e.employmentStatus === 'inactive' ? e.designation : null) ?? <span className="text-subtle">None</span>, true), col('department', 'Department', (e) => e.department?.name ?? ''), /* PODS OFF: col('pod', 'Pod', (e) => e.pod?.name ?? 'Shared'), */ col('availability', 'Availability', (e) => <StatusBadge status={e.employmentStatus === 'inactive' ? 'inactive' : e.availability} />)]}>
      <ImportModal open={importing} onClose={() => setImporting(false)} />
    </ResourcePage>
  );
}

export function EmployeePage() {
  const { id } = useParams();
  const can = useCan();
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') ?? 'overview';
  const query = useGet(`/employees/${id}/profile`);
  const { run, act } = useSend();
  const { options } = usePeople();
  const fields = useEmployeeFields();
  const [open, setOpen] = useState(null);
  useTitle(query.data?.name ?? 'Employee');
  const tabs = [['overview', 'Overview'], ['tasks', 'Tasks'], ['reviews', 'Reviews'], ['projects', 'Projects'], ['workload', 'Workload'], ['availability', 'Availability'], ['files', 'Documents', 'documents.view'], ['activity', 'Activity']].filter(([, , p]) => can(p)).map(([key, label]) => ({ key, label }));
  return (
    <QueryView query={query}>
      {(e) => {
        const isActive = e.employmentStatus === 'active';
        const total = e.openTasks + e.openReviews;
        return (
          <>
            <PageHeader back={{ to: '/employees', label: 'Employees' }} title={e.name} badge={<StatusBadge status={isActive ? e.availability : 'inactive'} />} description={[e.code, e.designation /* PODS OFF: , e.pod?.name ?? 'Shared' */].filter(Boolean).join(' · ')} actions={can('employees.edit') && <><Button variant="outline" onClick={() => setOpen('edit')}>Edit</Button>{isActive ? <Button variant="outline" onClick={() => setOpen('leave')}><UserMinus />Deactivate</Button> : <Button onClick={() => act(`/employees/${id}/reactivate`, {}, { success: 'Employee is active again. Use Edit to give them a position.' })}><UserPlus />Reactivate</Button>}</>} />
            <Tabs label="Employee sections" tabs={tabs} value={tab} onChange={(t) => setSearch({ tab: t }, { replace: true })} className="mb-4" />
            {tab === 'overview' && <div className="grid gap-4 lg:grid-cols-2"><SectionCard title="Work"><Details items={[['Position', e.position && `${e.position.code}, ${e.position.title}`], ['Reports to', e.position?.reportsTo && `${e.position.reportsTo.holder?.name ?? 'Vacant'}, ${e.position.reportsTo.title}`], ['Covered by', e.position?.backupPosition && `${e.position.backupPosition.holder?.name ?? 'Vacant'}, ${e.position.backupPosition.code}`], ['Department', e.department?.name], ['Open tasks', e.openTasks], ['Open reviews', e.openReviews], ['Work a day', hours(e.dailyCapacityMinutes ?? 480)], ['Joined', e.joiningDate && day(e.joiningDate, { dateStyle: 'medium' })]]} /></SectionCard><SectionCard title="Contact and skills"><Details items={[['Email', e.email], ['Phone', e.phone], ['Account', e.account ? <StatusBadge key="a" status={e.account.status} /> : 'No sign-in account'], ['Skills', e.skills?.length > 0 && <span className="flex flex-wrap gap-1.5">{e.skills.map((s) => <Pill key={s}>{s}</Pill>)}</span>], ['Notes', e.notes]]} /></SectionCard></div>}
            {tab === 'tasks' && <TaskViews fixed={{ assignee: id }} />}{tab === 'reviews' && <TaskViews fixed={{ checker: id }} />}
            {tab === 'projects' && <Card>{e.projects.length ? <ul className="divide-y px-5">{e.projects.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-3">{linkCell(`/projects/${p.id}`, p.name, p.code)}<StatusBadge status={p.status} /></li>)}</ul> : <EmptyState title="No projects yet" />}</Card>}
            {tab === 'workload' && <SectionCard title="Next 10 working days" description="Estimated work due each day against capacity">{e.workload.people[0] ? <ul className="space-y-2.5">{e.workload.people[0].days.map((d, i) => <li key={e.workload.days[i]} className="grid grid-cols-[100px_1fr_70px] items-center gap-3"><span className="text-[13px]">{day(e.workload.days[i], { weekday: 'short', day: 'numeric', month: 'short' })}</span>{d.away ? <span className="text-[13px] text-subtle">Away</span> : <Load value={d.load} />}<span className="text-right text-[13px] text-subtle">{hours(d.minutes)}</span></li>)}</ul> : <EmptyState title="No workload for inactive people" />}</SectionCard>}
            {tab === 'availability' && <Card>{e.leaves.length ? <ul className="divide-y px-5">{e.leaves.map((l) => <li key={l.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{day(l.from, { dateStyle: 'medium' })} – {day(l.to, { dateStyle: 'medium' })}</p><p className="text-[13px] text-subtle">{l.reason}</p></div><StatusBadge status={l.status} /></li>)}</ul> : <EmptyState title="No time off recorded" />}</Card>}
            {tab === 'files' && <FilesTab filter={e.account && { uploadedBy: e.account.id }} context={(f) => f.task?.title ?? f.project?.name} />}
            {tab === 'activity' && <SectionCard title="Recent activity">{e.activity.length ? <History events={e.activity} withTask /> : <EmptyState title="Nothing recorded yet" />}</SectionCard>}
            <FormModal open={open === 'edit'} onClose={() => setOpen(null)} wide title="Edit employee" fields={fields(e)} values={e} success="Employee saved" submitLabel="Save changes" onSubmit={(v) => run(`/employees/${id}`, { ...v, version: e.version }, 'PATCH')} />
            <FormModal open={open === 'leave'} onClose={() => setOpen(null)} title={`Deactivate ${e.name}?`} description={total ? `${plural(e.openTasks, 'open task')} and ${plural(e.openReviews, 'review')} must go to someone else.` : 'They have no open work. Their sign-in stops working.'} submitLabel="Deactivate" danger success="Employee deactivated" fields={[...(total ? [{ name: 'replacement', label: 'Who takes over', type: 'select', options: options.filter((o) => o.value !== id), required: true, wide: true }] : []), { name: 'reason', label: 'Reason', type: 'textarea', rows: 3, required: true }]} onSubmit={(v) => run(`/employees/${id}/deactivate`, v)} />
          </>
        );
      }}
    </QueryView>
  );
}

const ACTIVE = [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }];
const active = col('isActive', 'Status', (r) => <StatusBadge status={r.isActive ? 'active' : 'inactive'} />);
const activeField = { name: 'isActive', label: 'Active', type: 'checkbox' };
export const DepartmentsPage = () => <ResourcePage title="Departments" noun="department" description="How people are grouped" path="/departments" can={{ create: 'departments.create', edit: 'departments.edit' }} filters={[{ name: 'isActive', label: 'Statuses', options: ACTIVE }]} fields={[{ name: 'name', label: 'Name', required: true, wide: true }, activeField]} toForm={(d) => ({ isActive: true, ...d })} columns={[col('name', 'Department', (d) => <Link className="font-medium hover:underline" to={`/employees?department=${d.id}`}>{d.name}</Link>, true), active]} />;

export function DesignationsPage() {
  const departments = useOptions('/departments');
  return (
    <ResourcePage title="Designations" noun="designation" description="Job titles, and the role keys workflows use to find people" path="/designations" defaultSort="name" can={{ create: 'designations.create', edit: 'designations.edit' }} filters={[{ name: 'isActive', label: 'Statuses', options: ACTIVE }]}
      fields={[{ name: 'name', label: 'Job title', required: true }, { name: 'key', label: 'Role key', required: true, hint: 'Used by workflows, so it cannot change later.' }, { name: 'department', label: 'Department', type: 'select', options: departments }, { name: 'dailyCapacityMinutes', label: 'Minutes of work a day', type: 'number', min: 0 }, { name: 'requiredSkills', label: 'Skills needed', type: 'tags' }, { name: 'canExecute', label: 'Can do tasks', hint: 'Off for project managers and the Operations Director.', type: 'checkbox' }, { name: 'canCheck', label: 'Can check tasks', type: 'checkbox' }, activeField]}
      toForm={(d) => ({ isActive: true, canExecute: true, canCheck: true, ...d })}
      columns={[col('name', 'Job title', (d) => <span className="font-medium">{d.name}</span>, true), col('key', 'Role key', (d) => <Pill>{d.key}</Pill>, true), col('department', 'Department', (d) => d.department?.name ?? ''), col('may', 'Can', (d) => [d.canExecute && 'Do', d.canCheck && 'Check'].filter(Boolean).join(' and ') || 'Neither'), active]} />
  );
}
