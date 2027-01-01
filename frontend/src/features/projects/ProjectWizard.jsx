import { Check, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { SectionCard } from '@/components/cards/Card';
import { QueryView } from '@/components/feedback/QueryView';
import { EmptyState } from '@/components/feedback/States';
// PODS OFF: import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Details } from '@/components/ui/Controls';
import { Checkbox, Field, FormError, inputClass } from '@/components/ui/Field';
import { useGet, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useUser } from '@/stores/auth'; // PODS OFF: useCan
import { cn } from '@/utils/cn';
import { day, number, plural } from '@/utils/format';
import { PRIORITIES } from '@/utils/status';
import { useManagers } from '@/features/clients/ClientPages';

const STEPS = ['Client', 'Details', 'Workflow', 'Services', 'Team', 'Dates', 'Stages', 'People', 'Check', 'Confirm'];
const KEY = 'gv-new-project';
const VIA = { member: 'From the team you picked', seat: 'Their position', shared: 'Shared position', backup: 'Backup for a vacant position', other_pod: 'From another pod', manual: 'Chosen by you' };
const blank = () => ({ client: '', name: '', description: '', priority: 'medium', template: '', services: null, projectManager: '', /* PODS OFF: pod: '', */ members: [], startDate: new Date().toISOString().slice(0, 10), expectedCompletionDate: '', overrides: {}, idempotencyKey: crypto.randomUUID() });
const saved = () => { try { return { ...blank(), ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch { return blank(); } };

function TeamPicker({ people, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">Team members{value.length > 0 && ` (${value.length} selected)`}</legend>
      <div className="max-h-64 overflow-y-auto rounded-control border px-3 py-1">{people.map((p) => <Checkbox key={p.value} label={p.label} checked={value.includes(p.value)} onChange={(e) => onChange(e.target.checked ? [...value, p.value] : value.filter((id) => id !== p.value))} />)}</div>
      <span className="mt-1.5 block text-xs text-subtle">Tasks go to these people first, matched by position. You can change anyone in the People step.</span>
    </fieldset>
  );
}

function Choice({ label, value, onChange, options, hint }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] font-medium">{label}</span><select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>{hint && <span className="mt-1.5 block text-xs text-subtle">{hint}</span>}</label>;
}

/** One person in the allocation preview. Anyone can be replaced; problems must be. */
function Person({ entry, label, options, value, onChange }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-subtle">{label}</p>
      <select aria-label={label} value={value ?? entry.employee?.id ?? ''} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, 'h-10', entry.problem && 'border-danger')}><option value="">Choose a person</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <p className={cn('mt-1 text-xs', entry.problem ? 'text-danger-text' : 'text-subtle')}>{entry.problem ?? entry.warning ?? VIA[entry.via]}</p>
    </div>
  );
}

export default function ProjectWizard() {
  useTitle('New project');
  const navigate = useNavigate();
  const { employee } = useUser();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(saved);
  const [error, setError] = useState(null);
  const { run, busy } = useSend();
  const set = (values) => { setError(null); setForm((f) => ({ ...f, ...values })); };
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(form)); }, [form]);

  const clients = useOptions('/clients', (c) => c.companyName);
  const templates = useOptions('/projects/options/templates', undefined, {});
  const services = useGet(form.template && `/projects/options/services/${form.template}`);
  // PODS OFF
  // const can = useCan();
  // const podList = useGet('/pods', { pageSize: 100 });
  // const pods = (podList.data ?? []).filter((p) => p.isActive).map((p) => ({ value: p.id, label: p.name }));
  // const [addingPod, setAddingPod] = useState(false);
  const managers = useManagers();
  const { options: people } = usePeople();
  // People picked for the team are listed first wherever a person is chosen.
  const teamFirst = [...people].sort((a, b) => form.members.includes(b.value) - form.members.includes(a.value));
  const chosen = form.services ?? services.data ?? [];
  const [preview, setPreview] = useState({ isPending: true });
  const plan = { template: form.template, /* PODS OFF: pod: form.pod, */ members: form.members, services: chosen, startDate: form.startDate, overrides: form.overrides };
  const planKey = JSON.stringify(plan);
  useEffect(() => {
    if (step < 6) return undefined;
    let live = true;
    setPreview((p) => ({ ...p, isPending: !p.data }));
    run('/projects/preview', JSON.parse(planKey)).then((data) => live && setPreview({ data }), (err) => live && setPreview({ isError: true, error: err }));
    return () => { live = false; };
  }, [step, planKey, run]);
  // A project manager creates their own projects, so they are already chosen.
  useEffect(() => { if (!form.projectManager && managers.some((m) => m.value === employee?.id)) set({ projectManager: employee.id }); }, [managers.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const missing = [!form.client && 'Choose a client.', form.name.trim().length < 2 && 'Enter a project name.', !form.template && 'Choose a workflow.', services.isError && services.error.message, (!form.projectManager && 'Choose a project manager.') || (!form.members.length && 'Choose at least one team member.'), (!form.startDate && 'Choose a start date.') || (form.expectedCompletionDate && form.expectedCompletionDate < form.startDate && 'The completion date is before the start date.'), preview.isError && preview.error.message, false, preview.data?.unresolved > 0 && 'Choose a person for every unresolved role.', false];
  const next = () => { if (missing[step]) setError(missing[step]); else { setError(null); setStep(step + 1); } };
  const create = async () => {
    try {
      const { id, code } = await run('/projects', { ...plan, client: form.client, name: form.name.trim(), description: form.description.trim(), priority: form.priority, projectManager: form.projectManager, idempotencyKey: form.idempotencyKey, ...(form.expectedCompletionDate && { expectedCompletionDate: form.expectedCompletionDate }) });
      sessionStorage.removeItem(KEY);
      toast.success(`${code} created. The first tasks are ready to assign.`);
      navigate(`/projects/${id}?tab=board`);
    } catch (err) { setError([err.message, ...(err.details ?? []).map((d) => d.message)].join(' ')); }
  };
  const named = (options, value) => options.find((o) => o.value === value)?.label;
  const override = (key, value) => set({ overrides: value ? { ...form.overrides, [key]: value } : Object.fromEntries(Object.entries(form.overrides).filter(([k]) => k !== key)) });
  const allocations = (rows) => (
    <ul className="divide-y">{rows.map((a) => (
      <li key={a.id} className="grid items-start gap-3 py-3 sm:grid-cols-[120px_1fr_1fr]"><div><p className="font-medium">{a.executionRole} → {a.checkerRole}</p><p className="text-xs text-subtle">{plural(a.tasks, 'task')}</p></div><Person entry={a.doer} label={`${a.executionRole} does the work`} options={teamFirst} value={form.overrides[a.executionRole]} onChange={(v) => override(a.executionRole, v)} /><Person entry={a.checker} label={`${a.checkerRole} checks it`} options={teamFirst} value={form.overrides[a.id]} onChange={(v) => override(a.id, v)} /></li>
    ))}</ul>
  );
  const body = [
    () => <Choice label="Client" value={form.client} onChange={(client) => set({ client })} options={clients} hint="Not listed? Add the client first." />,
    () => <div className="space-y-4"><Field label="Project name" value={form.name} onChange={(e) => set({ name: e.target.value })} /><label className="block"><span className="mb-1.5 block text-[13px] font-medium">Description (optional)</span><textarea rows={4} className={cn(inputClass, 'h-auto py-2.5')} value={form.description} onChange={(e) => set({ description: e.target.value })} /></label><Choice label="Priority" value={form.priority} onChange={(priority) => set({ priority })} options={PRIORITIES} /></div>,
    () => (templates.length ? <Choice label="Workflow" value={form.template} onChange={(template) => set({ template, services: null, overrides: {} })} options={templates} hint="The project keeps its own copy, so later changes to the workflow do not affect it." /> : <EmptyState title="No workflow is available">Publish a workflow template first.</EmptyState>),
    () => <QueryView query={services}>{(list) => (list.length ? <fieldset><legend className="mb-2 text-[13px] text-subtle">Work for services you leave out is not created.</legend>{list.map((s) => <Checkbox key={s} label={s} checked={chosen.includes(s)} onChange={(e) => set({ services: e.target.checked ? [...chosen, s] : chosen.filter((x) => x !== s) })} />)}</fieldset> : <p>This workflow has no optional services. Every project gets all its tasks.</p>)}</QueryView>,
    () => <div className="space-y-4"><Choice label="Project manager" value={form.projectManager} onChange={(projectManager) => set({ projectManager })} options={managers} hint="Owns the project from start to finish." />
      <TeamPicker people={people} value={form.members} onChange={(members) => set({ members, overrides: {} })} />
      {people.length > 0 && !managers.length && <p className="rounded-control border bg-hover p-3 text-[13px]">Nobody holds a Project Manager position yet. Give someone that position in <Link to="/employees" className="font-medium underline">Employees</Link>. What you filled in stays here.</p>}</div>,
    /* PODS OFF: the Team step with pod selection.
    () => <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Choice label="Project manager" value={form.projectManager} onChange={(projectManager) => set({ projectManager })} options={managers} hint="Owns the project from start to finish." /><Choice label="Pod" value={form.pod} onChange={(pod) => set({ pod, overrides: {} })} options={pods} hint="Its people do the work." /></div>
      {podList.isSuccess && !pods.length && <div className="rounded-control border bg-hover p-3"><p className="font-medium">There is no pod yet</p><p className="mt-0.5 text-[13px]">{can('pods.create') ? 'Every project belongs to a pod. Create one here and carry on; people in shared positions can work for it right away.' : 'Every project belongs to a pod. Ask an administrator to create one. What you filled in stays here.'}</p>{can('pods.create') && <Button size="sm" className="mt-2" onClick={() => setAddingPod(true)}>Create a pod</Button>}</div>}
      {people.length > 0 && !managers.length && <p className="rounded-control border bg-hover p-3 text-[13px]">Nobody holds a Project Manager position yet. Choose someone for one in <Link to="/pods" className="font-medium underline">Team pods</Link>. What you filled in stays here.</p>}</div>,
    */
    () => <div className="grid gap-4 sm:grid-cols-2"><Field label="Start date" type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} hint="Moves to the next working day if it falls on a day off." /><Field label="Completion date (optional)" type="date" value={form.expectedCompletionDate} onChange={(e) => set({ expectedCompletionDate: e.target.value })} hint="Left empty, it follows the workflow." /></div>,
    () => <QueryView query={preview}>{(p) => <><p className="mb-3">{plural(p.summary.stages, 'stage')}, {plural(p.summary.cards, 'task')} and {plural(p.summary.activities, 'activity', 'activities')} will be created. Dates count working days from the start date, as set in the workflow.</p><ol className="space-y-2">{p.stages.map((s, i) => <li key={s.key} className="flex items-center gap-3 rounded-[14px] border p-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-primary-text">{i + 1}</span><div className="min-w-0 flex-1"><p className="font-medium">{s.title}</p><p className="text-[13px] text-subtle">{plural(s.workstreams, 'workstream')}, {plural(s.activities, 'activity', 'activities')}</p></div><span className="text-right text-[13px]">{day(s.startsOn)}{s.endsOn !== s.startsOn && ` – ${day(s.endsOn)}`}</span></li>)}</ol></>}</QueryView>,
    () => <QueryView query={preview}>{(p) => <><p className="mb-1 text-[13px] text-subtle">People are matched by position, your team first. Change anyone you like.</p>{allocations(p.allocations)}</>}</QueryView>,
    () => <QueryView query={preview}>{(p) => {
      const open = p.allocations.filter((a) => a.doer.problem || a.checker.problem), warnings = p.allocations.flatMap((a) => [a.doer.warning, a.checker.warning]).filter((w, i, all) => w && all.indexOf(w) === i);
      return <div className="space-y-4">{open.length ? <><p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-5 text-danger" aria-hidden />{plural(open.length, 'role')} still {open.length === 1 ? 'needs' : 'need'} a person</p>{allocations(open)}</> : <p className="flex items-center gap-2 font-medium"><Check className="size-5 text-success" aria-hidden />Every task has someone to do it and someone else to check it.</p>}{warnings.length > 0 && <ul className="list-disc rounded-control border border-warning/50 bg-warning/10 p-3 pl-8 text-[13px]">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}</div>;
    }}</QueryView>,
    () => <Details items={[['Client', named(clients, form.client)], ['Project', form.name], ['Workflow', named(templates, form.template)], ['Services', chosen.join(', ')], ['Project manager', named(managers, form.projectManager)], /* PODS OFF: ['Pod', named(pods, form.pod)], */ ['Team', form.members.map((id) => named(people, id)).join(', ')], ['Starts', day(form.startDate, { dateStyle: 'medium' })], ['Activities', number(preview.data?.summary.activities)]]} />,
  ];
  return (
    <>
      <PageHeader back={{ to: '/projects', label: 'Projects' }} title="New project" />
      <div className="grid items-start gap-4 lg:grid-cols-[220px_1fr]">
        <ol className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Steps">
          {STEPS.map((s, i) => <li key={s}><button type="button" disabled={i > step} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} className={cn('flex min-h-10 w-full items-center gap-2.5 rounded-control px-2.5 text-left font-medium pointer-coarse:min-h-11', i === step ? 'bg-primary-soft text-primary-text' : i < step ? 'hover:bg-hover' : 'text-subtle')}><span className={cn('grid size-6 shrink-0 place-items-center rounded-full border text-xs', i < step && 'border-transparent bg-primary text-on-primary')}>{i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}</span><span className={i === step ? '' : 'hidden sm:inline'}>{s}</span></button></li>)}
        </ol>
        <SectionCard title={`${step + 1}. ${STEPS[step]}`}>
          <FormError>{error}</FormError>
          <div className={error ? 'mt-4' : ''}>{body[step]()}</div>
          <div className="mt-6 flex justify-between gap-2 border-t pt-4"><Button variant="outline" disabled={!step} onClick={() => { setError(null); setStep(step - 1); }}>Back</Button>{step < 9 ? <Button onClick={next} disabled={step >= 6 && preview.isPending}>Continue</Button> : <Button busy={busy} onClick={create}>Create project</Button>}</div>
        </SectionCard>
      </div>
      {/* PODS OFF
      <FormModal open={addingPod} onClose={() => setAddingPod(false)} title="Create a pod" fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 2 }]} submitLabel="Create pod" success="Pod created" onSubmit={async (v) => { const pod = await run('/pods', v); set({ pod: pod.id, overrides: {} }); }} />
      */}
    </>
  );
}
