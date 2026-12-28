import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Display';
import { Checkbox, Field, FormError } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useApiForm } from '@/hooks/useApiForm';
import { inviteSchema } from '@/schemas/auth';
import { request } from '@/services/api';

function InviteForm({ onDone }) {
  const client = useQueryClient();
  const roles = useQuery({ queryKey: ['roles', 'assignable'], queryFn: () => request('/roles/assignable') });
  const form = useApiForm(inviteSchema, { name: '', email: '', roleIds: [] });
  const invite = async (values) => {
    const { data } = await request('/users', { method: 'POST', body: values });
    client.invalidateQueries({ queryKey: ['users'] });
    if (data.mailError) toast.error(`The account was created. ${data.mailError} Use “Resend invitation” once email works.`, { duration: 12_000 });
    else toast.success(`Invitation sent to ${values.email}`);
    onDone();
  };
  return (
    <form noValidate onSubmit={form.submit(invite)} className="space-y-4">
      <FormError>{form.errors.root?.message}</FormError>
      <Field label="Name" autoComplete="off" error={form.errors.name} {...form.register('name')} />
      <Field label="Work email" type="email" autoComplete="off" error={form.errors.email} {...form.register('email')} />
      <fieldset aria-describedby={form.errors.roleIds ? 'roles-error' : undefined}>
        <legend className="mb-1.5 text-[13px] font-medium">Roles</legend>
        <div className="max-h-64 space-y-1 overflow-y-auto rounded-control border p-3">
          {roles.isPending && <Skeleton className="h-28" />}
          {roles.isError && <div className="text-[13px]">{roles.error.message} <Button variant="ghost" size="sm" onClick={() => roles.refetch()}>Try again</Button></div>}
          {roles.data?.data.map((r) => <Checkbox key={r.id} value={r.id} label={r.name} hint={r.description} {...form.register('roleIds')} />)}
        </div>
        {form.errors.roleIds && <p id="roles-error" role="alert" className="mt-1.5 text-[13px] text-danger-text">{form.errors.roleIds.message}</p>}
      </fieldset>
      <div className="flex justify-end gap-2 pt-2"><Button variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" busy={form.busy}>Send invitation</Button></div>
    </form>
  );
}

export function InviteUserModal({ open, onClose }) {
  return <Modal open={open} onOpenChange={(v) => !v && onClose()} title="Invite a person" description="They get an email with a link to choose a password. It works for 72 hours."><InviteForm onDone={onClose} /></Modal>;
}
