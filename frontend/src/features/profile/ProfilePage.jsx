import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Card, SectionCard } from '@/components/cards/Card';
import { ErrorState } from '@/components/feedback/States';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Avatar, Pill, Skeleton } from '@/components/ui/Display';
import { Field, FormError } from '@/components/ui/Field';
import { useApiForm } from '@/hooks/useApiForm';
import { useTitle } from '@/hooks/useTitle';
import { changePasswordSchema, profileSchema } from '@/schemas/auth';
import { request } from '@/services/api';
import { useAuth, useUser } from '@/stores/auth';
import { ago, dateTime, device } from '@/utils/format';

function Details() {
  const user = useUser();
  const form = useApiForm(profileSchema, { name: user.name });
  const save = async (values) => {
    const { data } = await request('/auth/me', { method: 'PATCH', body: values });
    useAuth.setState((s) => ({ user: { ...s.user, name: data.name } }));
    form.reset({ name: data.name });
    toast.success('Your name was updated');
  };
  return (
    <SectionCard title="Your details">
      <form noValidate onSubmit={form.submit(save)} className="space-y-4">
        <FormError>{form.errors.root?.message}</FormError>
        <Field label="Name" autoComplete="name" error={form.errors.name} {...form.register('name')} />
        <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
          <div><dt className="text-subtle">Email</dt><dd className="font-medium break-all">{user.email}</dd></div>
          {user.employee && <div><dt className="text-subtle">Position</dt><dd className="font-medium">{user.employee.designation} ({user.employee.code})</dd></div>}
        </dl>
        <Button type="submit" busy={form.busy} disabled={!form.formState.isDirty}>Save name</Button>
      </form>
    </SectionCard>
  );
}

function Password() {
  const client = useQueryClient();
  const form = useApiForm(changePasswordSchema, { currentPassword: '', password: '', confirm: '' }, { fieldMap: { newPassword: 'password' } });
  const save = async ({ currentPassword, password }) => {
    await request('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword: password } });
    form.reset();
    client.invalidateQueries({ queryKey: ['sessions'] });
    toast.success('Password changed. Your other devices were signed out.');
  };
  return (
    <SectionCard title="Password" description="Changing it signs out your other devices">
      <form noValidate onSubmit={form.submit(save)} className="space-y-4">
        <FormError>{form.errors.root?.message}</FormError>
        <Field label="Current password" type="password" autoComplete="current-password" error={form.errors.currentPassword} {...form.register('currentPassword')} />
        <Field label="New password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={form.errors.password} {...form.register('password')} />
        <Field label="Repeat new password" type="password" autoComplete="new-password" error={form.errors.confirm} {...form.register('confirm')} />
        <Button type="submit" busy={form.busy}>Change password</Button>
      </form>
    </SectionCard>
  );
}

function List({ query, children }) {
  if (query.isPending) return <div role="status" className="space-y-3"><span className="sr-only">Loading</span><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return <ul className="-my-2 divide-y">{query.data.data.map(children)}</ul>;
}

function Sessions() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['sessions'], queryFn: () => request('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id) => request(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('That device was signed out'),
    onError: (err) => toast.error(err.message),
    onSettled: () => client.invalidateQueries({ queryKey: ['sessions'] }),
  });
  return (
    <SectionCard title="Signed-in devices" description="Sign out any you do not recognise">
      <List query={query}>
        {(s) => {
          const Icon = /Mobile|Android|iPhone/.test(s.userAgent ?? '') ? Smartphone : Laptop;
          return (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <Icon className="size-5 shrink-0 text-subtle" aria-hidden />
              <div className="min-w-0 flex-1"><p className="font-medium">{device(s.userAgent)}</p><p className="text-[13px] text-subtle">{s.ip} · active {ago(s.lastSeenAt)}</p></div>
              {s.isCurrent ? <Pill>This device</Pill> : <Button variant="outline" size="sm" busy={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>Sign out</Button>}
            </li>
          );
        }}
      </List>
    </SectionCard>
  );
}

const OUTCOMES = { success: 'Signed in', wrong_password: 'Wrong password', deactivated: 'Account was deactivated' };
function LoginHistory() {
  const query = useQuery({ queryKey: ['login-history'], queryFn: () => request('/auth/login-history') });
  return (
    <SectionCard title="Recent sign-ins" description="The last 20 attempts" bodyClassName="max-h-96 overflow-y-auto">
      <List query={query}>{(e) => <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]"><div><p className="font-medium">{OUTCOMES[e.outcome]}</p><p className="text-subtle">{device(e.userAgent)} · {e.ip}</p></div><p className="text-right text-subtle">{dateTime(e.at)}</p></li>}</List>
    </SectionCard>
  );
}

export default function ProfilePage() {
  useTitle('Profile & security');
  const user = useUser();
  return (
    <>
      <PageHeader title="Profile & security" />
      <Card className="mb-4 flex items-center gap-4 p-5"><Avatar name={user.name} className="size-14 text-lg" /><div><p className="font-display text-lg font-semibold">{user.name}</p><div className="mt-1 flex flex-wrap gap-1.5">{user.roles.map((r) => <Pill key={r.key}>{r.name}</Pill>)}</div></div></Card>
      <div className="grid items-start gap-4 lg:grid-cols-2"><div className="grid gap-4"><Details /><Password /></div><div className="grid gap-4"><Sessions /><LoginHistory /></div></div>
    </>
  );
}
