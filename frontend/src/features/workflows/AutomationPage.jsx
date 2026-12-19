import { FlaskConical, Pencil, Plus, RotateCw, Trash2, X, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { col } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput, Tabs } from '@/components/ui/Controls';
import { StatusBadge } from '@/components/ui/Display';
import { Checkbox, Field, FormError, inputClass } from '@/components/ui/Field';
import { ConfirmationDialog, Modal } from '@/components/ui/Overlay';
import { useGet, useListParams, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { dateTime, plural } from '@/utils/format';
import { optionsOf, PRIORITIES, TASK_STATUSES } from '@/utils/status';

const OPERATORS = [{ value: 'is', label: 'is' }, { value: 'is_not', label: 'is not' }, { value: 'more_than', label: 'is more than' }, { value: 'less_than', label: 'is less than' }];
const ACTIONS = { notify: 'Notify people', assign_task: 'Assign the task', create_task: 'Create a task', email: 'Send an email', whatsapp: 'Send a WhatsApp message', webhook: 'Call a webhook' };
const PEOPLE = { assignee: 'The person doing it', checker: 'The checker', manager: 'The project manager', operations: 'Operations Director', founders: 'Founders' };
const blankAction = (type) => ({ type, ...(type === 'notify' && { to: ['manager'], message: '' }), ...(type === 'create_task' && { title: '', assignee: '', checker: '', dueInDays: 1 }), ...(type === 'email' && { address: '', subject: '', message: '' }), ...(type === 'whatsapp' && { message: '' }), ...(type === 'webhook' && { webhook: '' }) });

function Choose({ label, value, onChange, options, className }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} ${className ?? ''}`}><option value="">{label}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

function RuleForm({ rule, options, onClose }) {
  const { run, busy } = useSend();
  const [form, setForm] = useState({ name: '', description: '', isActive: false, trigger: '', conditions: [], actions: [blankAction('notify')], ...rule });
  const [error, setError] = useState(null);
  const [test, setTest] = useState({ search: '' });
  const projects = useOptions('/projects'), pods = useOptions('/pods');
  const { options: people } = usePeople();
  const { data: tasks = [] } = useGet(test.open && '/tasks', { search: test.search, pageSize: 8 });
  const choices = { project: projects, pod: pods, assignee: people, status: optionsOf(...TASK_STATUSES), priority: PRIORITIES };
  const set = (values) => setForm((f) => ({ ...f, ...values }));
  const edit = (list, i, values) => set({ [list]: form[list].map((x, j) => (j === i ? { ...x, ...values } : x)) });
  const drop = (list, i) => set({ [list]: form[list].filter((_, j) => j !== i) });
  const fail = (err) => setError([err.message, ...(err.details ?? []).map((d) => d.message)].filter((m, i, all) => all.indexOf(m) === i).join(' '));
  const save = async (e) => {
    e.preventDefault();
    setError(null);
    const { name, description, isActive, trigger, conditions, actions } = form;
    if (!trigger) { setError('Choose when this rule runs.'); return; }
    try { await run(rule?.id ? `/automation/rules/${rule.id}` : '/automation/rules', { name, description: description ?? '', isActive, trigger, conditions, actions, ...(rule?.id && { version: rule.version }) }, rule?.id ? 'PATCH' : 'POST'); onClose(); } catch (err) { fail(err); }
  };
  const tryOn = async (task) => { try { setTest({ ...test, result: await run('/automation/test', { conditions: form.conditions, task: task.id }), title: task.title }); } catch (err) { fail(err); } };
  const area = (label, value, onChange) => <textarea aria-label={label} placeholder={label} rows={2} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} h-auto py-2.5`} />;
  return (
    <form noValidate onSubmit={save} className="space-y-5">
      <FormError>{error}</FormError>
      <Field label="Name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <section><h3 className="mb-2 font-semibold">When</h3><Choose label="Choose what starts it" value={form.trigger} onChange={(trigger) => set({ trigger })} options={Object.entries(options.triggers).map(([value, label]) => ({ value, label }))} /></section>
      <section>
        <h3 className="mb-2 font-semibold">Only if</h3>
        <ul className="space-y-2">{form.conditions.map((c, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_150px_1fr_auto]"><Choose label="Field" value={c.field} onChange={(field) => edit('conditions', i, { field, value: '' })} options={Object.entries(options.fields).map(([value, label]) => ({ value, label }))} className="max-sm:col-span-2" /><Choose label="Comparison" value={c.operator} onChange={(operator) => edit('conditions', i, { operator })} options={OPERATORS} className="max-sm:col-span-2" />{choices[c.field] ? <Choose label="Value" value={c.value} onChange={(value) => edit('conditions', i, { value })} options={choices[c.field]} /> : <input aria-label="Value" placeholder="Value" value={c.value} onChange={(e) => edit('conditions', i, { value: e.target.value })} className={inputClass} />}<Button variant="ghost" size="icon" aria-label="Remove condition" onClick={() => drop('conditions', i)}><X /></Button></li>
        ))}</ul>
        {!form.conditions.length && <p className="text-[13px] text-subtle">No conditions: it runs every time.</p>}
        <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => set({ conditions: [...form.conditions, { field: 'priority', operator: 'is', value: '' }] })}><Plus />Add condition</Button><Button size="sm" variant="outline" onClick={() => setTest({ search: '', open: !test.open })}><FlaskConical />Try on a task</Button></div>
        {test.open && <div className="mt-3 rounded-control border p-3"><SearchInput value={test.search} onChange={(search) => setTest((t) => ({ ...t, search }))} label="Find a task to try" />{test.result ? <div className="mt-3 text-[13px]"><p className="font-medium">{test.result.wouldRun ? 'It would run' : 'It would not run'} for “{test.title}”.</p><ul className="list-disc pl-5">{test.result.checks.map((c, i) => <li key={i}>{options.fields[c.field]}: {c.passes ? 'matches' : 'does not match'}</li>)}</ul></div> : <ul className="mt-2">{tasks.map((t) => <li key={t.id}><button type="button" onClick={() => tryOn(t)} className="w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-hover">{t.title} <span className="text-subtle">{t.project?.name}</span></button></li>)}</ul>}<p className="mt-2 text-xs text-subtle">Trying a rule changes nothing.</p></div>}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Then</h3>
        <ul className="space-y-3">{form.actions.map((a, i) => (
          <li key={i} className="space-y-2 rounded-[14px] border p-3">
            <div className="flex gap-2"><Choose label="Action" value={a.type} onChange={(type) => type && set({ actions: form.actions.map((x, j) => (j === i ? blankAction(type) : x)) })} options={Object.entries(ACTIONS).map(([value, label]) => ({ value, label }))} /><Button variant="ghost" size="icon" aria-label="Remove action" onClick={() => drop('actions', i)}><X /></Button></div>
            {a.type === 'notify' && <div className="grid sm:grid-cols-2">{options.recipients.map((r) => <Checkbox key={r} label={PEOPLE[r]} checked={a.to.includes(r)} onChange={(e) => edit('actions', i, { to: e.target.checked ? [...a.to, r] : a.to.filter((x) => x !== r) })} />)}</div>}
            {a.type === 'create_task' && <div className="grid gap-2 sm:grid-cols-2"><input aria-label="Task title" placeholder="Task title" value={a.title} onChange={(e) => edit('actions', i, { title: e.target.value })} className={`${inputClass} sm:col-span-2`} /><Choose label="Who does it" value={a.assignee} onChange={(assignee) => edit('actions', i, { assignee })} options={people} /><Choose label="Who checks it" value={a.checker} onChange={(checker) => edit('actions', i, { checker })} options={people} /><label className="text-[13px]">Due in days<input type="number" min={0} value={a.dueInDays} onChange={(e) => edit('actions', i, { dueInDays: Number(e.target.value) })} className={inputClass} /></label></div>}
            {a.type === 'email' && <div className="grid gap-2 sm:grid-cols-2"><input type="email" aria-label="Email address" placeholder="Email address" value={a.address} onChange={(e) => edit('actions', i, { address: e.target.value })} className={inputClass} /><input aria-label="Subject" placeholder="Subject" value={a.subject} onChange={(e) => edit('actions', i, { subject: e.target.value })} className={inputClass} /></div>}
            {a.type === 'webhook' && (options.webhooks.length ? <Choose label="Webhook" value={a.webhook} onChange={(webhook) => edit('actions', i, { webhook })} options={options.webhooks.map((w) => ({ value: w.id, label: w.name }))} /> : <p className="text-[13px]">Add a webhook in Integrations first.</p>)}
            {'message' in a && area('Message', a.message, (m) => edit('actions', i, { message: m }))}
            {('message' in a || a.type === 'create_task') && <p className="text-xs text-subtle">You can use {'{{task}}, {{project}}, {{assignee}}, {{manager}} and {{status}}'}.</p>}
            {a.type === 'assign_task' && <p className="text-[13px] text-subtle">Assigns a ready task to its planned person, as the project manager would.</p>}
          </li>
        ))}</ul>
        <Button size="sm" variant="outline" className="mt-2" onClick={() => set({ actions: [...form.actions, blankAction('notify')] })}><Plus />Add action</Button>
      </section>
      <Checkbox label="Turn this rule on" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Save rule</Button></div>
    </form>
  );
}

function Runs({ canConfigure }) {
  const [params, set] = useListParams();
  const query = useGet('/automation/runs', { page: params.page, status: params.status });
  const { act, busy } = useSend();
  return (
    <Card>
      <div className="border-b p-3"><FilterSelect label="Results" value={params.status} onChange={(status) => set({ status })} options={optionsOf('succeeded', 'failed', 'running')} /></div>
      <QueryView query={query}>{(rows, meta) => <DataTable label="Rule runs" rows={rows} meta={meta} onPage={(page) => set({ page })} empty={<EmptyState title="No runs yet">A run is recorded each time a rule acts.</EmptyState>} columns={[col('rule', 'Rule', (r) => <span className="font-medium">{r.rule?.name ?? 'Deleted rule'}</span>), col('about', 'About', (r) => (r.task ? <Link to={`/tasks/${r.task.id}`} className="hover:underline">{r.task.title}</Link> : r.project?.name)), col('what', 'What happened', (r) => <ul className="text-[13px]">{r.results.map((x, i) => <li key={i} className={x.ok ? '' : 'text-danger-text'}>{x.message}</li>)}</ul>), col('when', 'When', (r) => dateTime(r.createdAt)), col('status', 'Result', (r) => <StatusBadge status={r.status} />), col('retry', '', (r) => r.status === 'failed' && canConfigure && <Button size="sm" variant="outline" disabled={busy} onClick={() => act(`/automation/runs/${r.id}/retry`, {}, { success: 'Tried again' })}><RotateCw />Retry</Button>)]} />}</QueryView>
    </Card>
  );
}

export default function AutomationPage() {
  useTitle('Automation rules');
  const can = useCan();
  const canConfigure = can('automation.configure');
  const [params, set] = useListParams({ tab: 'rules' });
  const options = useGet('/automation/options');
  const query = useGet('/automation/rules', { pageSize: 100 });
  const { act, busy } = useSend();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  return (
    <>
      <PageHeader title="Automation rules" description="Let the system react when something happens. Rules follow the same checks as people." actions={canConfigure && <Button onClick={() => setEditing({})}><Plus />Add rule</Button>} />
      <Tabs label="Automation" value={params.tab} onChange={(tab) => set({ tab, status: '' })} className="mb-4" tabs={[{ key: 'rules', label: 'Rules' }, { key: 'runs', label: 'History' }]} />
      {params.tab === 'runs' ? <Runs canConfigure={canConfigure} /> : (
        <QueryView query={options}>{(o) => <QueryView query={query}>{(rules) => (rules.length ? <div className="grid gap-4 lg:grid-cols-2">{rules.map((r) => (
          <Card key={r.id} className="flex flex-col p-5"><div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{r.name}</h2><StatusBadge status={r.isActive ? 'active' : 'paused'} /></div><p className="mt-2 text-[13px]"><span className="text-subtle">When</span> {o.triggers[r.trigger].toLowerCase()}{r.conditions.length > 0 && <>, <span className="text-subtle">if</span> {plural(r.conditions.length, 'condition')} {r.conditions.length === 1 ? 'matches' : 'match'}</>}</p><ul className="mt-1 list-disc pl-5 text-[13px]">{r.actions.map((a, i) => <li key={i}>{ACTIONS[a.type]}{a.message && `: ${a.message}`}</li>)}</ul>
            {canConfigure && <div className="mt-auto flex gap-1 pt-4"><Button size="sm" variant="outline" disabled={busy} onClick={() => act(`/automation/rules/${r.id}`, { isActive: !r.isActive, version: r.version }, { method: 'PATCH', success: r.isActive ? 'Rule turned off' : 'Rule turned on' })}>{r.isActive ? 'Turn off' : 'Turn on'}</Button><Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}><Trash2 /></Button></div>}</Card>
        ))}</div> : <Card><EmptyState icon={Zap} title="No rules yet">{canConfigure ? 'For example: when a task is overdue, notify the project manager.' : 'An administrator can add them.'}</EmptyState></Card>)}</QueryView>}</QueryView>
      )}
      <Modal open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} wide title={editing?.id ? 'Edit rule' : 'Add rule'}>{editing && options.data && <RuleForm rule={editing} options={options.data} onClose={() => setEditing(null)} />}</Modal>
      <ConfirmationDialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)} danger busy={busy} title="Delete this rule?" description={`“${deleting?.name}” stops at once. Its history is kept.`} confirmLabel="Delete" onConfirm={async () => { await act(`/automation/rules/${deleting.id}`, {}, { method: 'DELETE', success: 'Rule deleted' }); setDeleting(null); }} />
    </>
  );
}
