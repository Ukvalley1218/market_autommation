import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SectionCard } from '@/components/cards/Card';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Display';
import { useGet, useListParams, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan, useUser } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { plural } from '@/utils/format';

const SCOPE = { own: 'Own', assigned: 'Assigned to them', projects: 'Their projects', pod: 'Their pod', department: 'Their department', organization: 'Everything' };
const NAMES = { handovers: 'Client handovers', library: 'Task library', workload: 'Workload and simulator', audit: 'Audit logs', recurring: 'Recurring tasks', automation: 'Automation rules', approvals: 'Client approvals' };
const word = (t) => t[0].toUpperCase() + t.slice(1);

function Matrix({ role, modules, scopes, editable }) {
  const { act, busy } = useSend();
  const [draft, setDraft] = useState(role.permissions);
  const changed = JSON.stringify(Object.entries(draft).sort()) !== JSON.stringify(Object.entries(role.permissions).sort());
  const set = (permission, scope) => setDraft((d) => { const { [permission]: _old, ...rest } = d; return scope ? { ...rest, [permission]: scope } : rest; });
  return (
    <SectionCard title={role.name} description={role.description} action={editable && <Button disabled={!changed} busy={busy} onClick={() => act(`/roles/${role.id}`, { permissions: draft, version: role.version }, { method: 'PATCH', success: 'Role saved. It applies at once.' })}>Save changes</Button>}>
      {role.grantsAll ? <p>This role can do everything. It cannot be limited.</p> : (
        <div className="divide-y">{Object.entries(modules).map(([module, actions]) => (
          <fieldset key={module} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[170px_1fr]"><legend className="sr-only">{NAMES[module] ?? word(module)}</legend><p aria-hidden className="pt-1.5 font-medium">{NAMES[module] ?? word(module)}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">{actions.map((a) => { const key = `${module}.${a}`; return <label key={a} className="text-xs text-subtle">{word(a)}<select value={draft[key] ?? ''} disabled={!editable} onChange={(e) => set(key, e.target.value)} className={cn('mt-0.5 block h-9 w-full rounded-lg border px-2 text-[13px] text-ink pointer-coarse:h-11', draft[key] ? 'border-primary/40 bg-primary-soft' : 'bg-card')}><option value="">No</option>{scopes.map((s) => <option key={s} value={s}>{SCOPE[s]}</option>)}</select></label>; })}</div></fieldset>
        ))}</div>
      )}
    </SectionCard>
  );
}

export default function RolesPage() {
  useTitle('Roles & permissions');
  const can = useCan();
  const user = useUser();
  const query = useGet('/roles');
  const { run, act } = useSend();
  const [params, set] = useListParams();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Roles & permissions" description="What each role can do, and on which records. The server checks this on every request." actions={can('roles.manage') && <Button onClick={() => setAdding(true)}><Plus />Add role</Button>} />
      <QueryView query={query}>
        {({ modules, scopes, roles }) => {
          const role = roles.find((r) => r.id === params.role) ?? roles.find((r) => !r.grantsAll) ?? roles[0];
          const held = user.roles.some((r) => r.id === role.id);
          const editable = can('roles.manage') && !role.grantsAll && !held;
          return (
            <div className="grid items-start gap-4 lg:grid-cols-[260px_1fr]">
              <ul className="rounded-card border bg-card p-2">{roles.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === role.id} onClick={() => set({ role: r.id })} className={cn('w-full rounded-control px-3 py-2 text-left', r.id === role.id ? 'bg-primary-soft text-primary-text' : 'hover:bg-hover')}><span className="block font-medium">{r.name}</span><span className={cn('text-xs', r.id !== role.id && 'text-subtle')}>{plural(r.users, 'person', 'people')}{!r.isActive && ', off'}</span></button></li>)}</ul>
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2"><Pill>{role.isSystem ? 'Built in' : 'Custom'}</Pill>{held && <span className="text-[13px] text-on-canvas">You hold this role, so someone else must change it.</span>}{editable && !role.isSystem && <Button size="sm" variant="outline" onClick={() => act(`/roles/${role.id}`, { isActive: !role.isActive, version: role.version }, { method: 'PATCH', success: role.isActive ? 'Role turned off' : 'Role turned on' })}>{role.isActive ? 'Turn off' : 'Turn on'}</Button>}</div>
                <Matrix key={`${role.id}:${role.version}`} role={role} modules={modules} scopes={scopes} editable={editable} />
              </div>
              <FormModal open={adding} onClose={() => setAdding(false)} title="Add role" submitLabel="Create role" fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 2 }, { name: 'from', label: 'Start from the permissions of', type: 'select', options: roles.filter((r) => !r.grantsAll).map((r) => ({ value: r.id, label: r.name })), placeholder: 'No permissions', wide: true }]}
                onSubmit={async ({ from, ...v }) => { const r = await run('/roles', { ...v, permissions: roles.find((x) => x.id === from)?.permissions ?? {} }); toast.success('Role created'); set({ role: r.id }); }} />
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
