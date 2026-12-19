import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, MoreHorizontal, RotateCcw, Search, Send, UserPlus, Users, UserX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Card } from '@/components/cards/Card';
import { EmptyState, ErrorState } from '@/components/feedback/States';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/Button';
import { Avatar, Pill, StatusBadge } from '@/components/ui/Display';
import { inputClass } from '@/components/ui/Field';
import { ConfirmationDialog, Menu, MenuItem } from '@/components/ui/Overlay';
import { useTitle } from '@/hooks/useTitle';
import { request } from '@/services/api';
import { useCan, useUser } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { ago } from '@/utils/format';
import { FormModal } from '@/components/forms/FormModal';
import { useOptions, usePeople } from '@/hooks/useData';
import { InviteUserModal } from './InviteUserModal';

const DONE = { 'resend-invitation': 'A new invitation was sent', deactivate: 'Account deactivated and signed out', reactivate: 'Account reactivated' };

/** Filters live in the address, so a view can be shared or reloaded. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (!('page' in changes)) next.delete('page');
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    return next;
  }, { replace: true });
  return [{ search: params.get('search') ?? '', status: params.get('status') ?? '', sort: params.get('sort') ?? 'name', page: params.get('page') ?? '1', invite: params.has('invite') }, set];
}

export default function UsersPage() {
  useTitle('User Management');
  const me = useUser();
  const can = useCan();
  const client = useQueryClient();
  const [filters, setFilters] = useFilters();
  const { search, status, sort, page, invite } = filters;
  const [text, setText] = useState(search);
  const [leaving, setLeaving] = useState(null);
  const [access, setAccess] = useState(null);
  const roles = useOptions(can('users.create') ? '/roles/assignable' : null, undefined, {});
  const { options: people } = usePeople();

  useEffect(() => {
    if (text.trim() === search) return undefined;
    const timer = setTimeout(() => setFilters({ search: text.trim() }), 300);
    return () => clearTimeout(timer);
  });

  const query = useQuery({
    queryKey: ['users', { search, status, sort, page }], placeholderData: keepPreviousData,
    queryFn: () => request(`/users?${new URLSearchParams({ sort, page, ...(search && { search }), ...(status && { status }) })}`),
  });
  const { mutate: act, isPending } = useMutation({
    mutationFn: ({ id, action }) => request(`/users/${id}/${action}`, { method: 'POST' }),
    onSuccess: (_d, { action }) => toast.success(DONE[action]),
    onError: (err) => toast.error(err.message),
    onSettled: () => { setLeaving(null); client.invalidateQueries({ queryKey: ['users'] }); },
  });

  const canEdit = can('users.edit');
  const columns = useMemo(() => [
    { id: 'name', meta: { title: 'Name', sortable: true, className: 'pr-12 md:pr-5' }, cell: ({ row: { original: u } }) => <div className="flex min-w-0 items-center gap-3"><Avatar name={u.name} /><div className="min-w-0"><p className="truncate font-medium">{u.name}{u.id === me.id && ' (you)'}</p><p className="truncate text-[13px] text-subtle">{u.email}</p></div></div> },
    { id: 'roles', meta: { title: 'Roles', mobileLabel: true }, cell: ({ row: { original: u } }) => <div className="flex flex-wrap gap-1">{u.roles.map((r) => <Pill key={r.id}>{r.name}</Pill>)}</div> },
    { id: 'status', meta: { title: 'Status', mobileLabel: true }, cell: ({ row: { original: u } }) => <StatusBadge status={u.status} /> },
    { id: 'lastLoginAt', meta: { title: 'Last sign-in', sortable: true, mobileLabel: true, className: 'text-subtle' }, cell: ({ row: { original: u } }) => (u.lastLoginAt ? ago(u.lastLoginAt) : 'Never') },
    ...(canEdit ? [{
      id: 'actions', meta: { title: <span className="sr-only">Actions</span>, className: 'absolute top-2 right-3 md:static md:text-right' },
      cell: ({ row: { original: u } }) => u.id !== me.id && (
        <Menu label={`Actions for ${u.name}`} trigger={<Button variant="ghost" size="icon" aria-label={`Actions for ${u.name}`}><MoreHorizontal /></Button>}>
          {roles.length > 0 && <MenuItem icon={KeyRound} onSelect={() => setAccess(u)}>Change access</MenuItem>}
          {u.status === 'invited' && <MenuItem icon={Send} onSelect={() => act({ id: u.id, action: 'resend-invitation' })}>Resend invitation</MenuItem>}
          {u.status === 'deactivated' ? <MenuItem icon={RotateCcw} onSelect={() => act({ id: u.id, action: 'reactivate' })}>Reactivate</MenuItem> : <MenuItem icon={UserX} danger onSelect={() => setLeaving(u)}>Deactivate</MenuItem>}
        </Menu>
      ),
    }] : []),
  ], [act, canEdit, me.id, roles.length]);

  const filtered = Boolean(search || status);
  return (
    <>
      <PageHeader title="User Management" description="Who can sign in, and what they can do." actions={can('users.create') && <Button onClick={() => setFilters({ invite: '1' })}><UserPlus aria-hidden />Invite a person</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-4">
          <label className="relative min-w-56 flex-1 sm:max-w-sm"><span className="sr-only">Search by name or email</span><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name or email" className={cn(inputClass, 'pl-9')} /></label>
          <label><span className="sr-only">Status</span><select value={status} onChange={(e) => setFilters({ status: e.target.value })} className={cn(inputClass, 'w-auto min-w-40')}><option value="">All statuses</option><option value="active">Active</option><option value="invited">Invited</option><option value="deactivated">Deactivated</option></select></label>
        </div>
        {query.isError && !query.data ? <ErrorState error={query.error} onRetry={query.refetch} title="People could not be loaded" /> : (
          <DataTable label="Users" columns={columns} rows={query.data?.data} meta={query.data?.meta} loading={query.isFetching} sort={sort} onSort={(s) => setFilters({ sort: s })} onPage={(p) => setFilters({ page: String(p) })}
            empty={<EmptyState icon={Users} title={filtered ? 'No one matches these filters' : 'No one here yet'} className="py-14" action={filtered && <Button variant="outline" onClick={() => { setText(''); setFilters({ search: '', status: '' }); }}>Clear filters</Button>} />} />
        )}
      </Card>
      <FormModal open={Boolean(access)} onClose={() => setAccess(null)} title={`Access for ${access?.name}`} description="Changes apply at once." submitLabel="Save access" success="Access changed" values={{ roleIds: access?.roles.map((r) => r.id), employee: access?.employee?.id }}
        fields={[{ name: 'roleIds', label: 'Roles', type: 'multi', options: roles, required: true }, { name: 'employee', label: 'Employee record', type: 'select', options: people, empty: null, wide: true, hint: 'Links this account to the person’s tasks and reviews.', placeholder: 'Not linked' }]}
        onSubmit={async (v) => { await request(`/users/${access.id}`, { method: 'PATCH', body: v }); client.invalidateQueries(); }} />
      {can('users.create') && <InviteUserModal open={invite} onClose={() => setFilters({ invite: '' })} />}
      <ConfirmationDialog open={Boolean(leaving)} onOpenChange={(v) => !v && setLeaving(null)} danger busy={isPending} title={`Deactivate ${leaving?.name}?`} confirmLabel="Deactivate"
        description="They are signed out everywhere and cannot sign in again until you reactivate them. Their history is kept." onConfirm={() => act({ id: leaving.id, action: 'deactivate' })} />
    </>
  );
}
