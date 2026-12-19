import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/States';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, FormError } from '@/components/ui/Field';
import { useApiForm } from '@/hooks/useApiForm';
import { useTitle } from '@/hooks/useTitle';
import { forgotSchema, loginSchema, newPasswordSchema } from '@/schemas/auth';
import { request, signIn } from '@/services/api';
import { useAuth } from '@/stores/auth';
import { AuthLayout } from './AuthLayout';

const textLink = 'rounded text-[13px] font-medium text-primary-text underline-offset-4 hover:underline';

export function LoginPage() {
  useTitle('Sign in');
  const { state } = useLocation();
  const status = useAuth((s) => s.status);
  const form = useApiForm(loginSchema, { email: state?.email ?? '', password: '', remember: false });
  if (status === 'authenticated') return <Navigate to={state?.from ?? '/'} replace />;
  return (
    <AuthLayout title="Sign in" description={state?.notice ?? 'Use your work email to continue.'}>
      <form noValidate onSubmit={form.submit(signIn)} className="space-y-5">
        <FormError>{form.errors.root?.message}</FormError>
        <Field label="Email" type="email" autoComplete="username" autoFocus error={form.errors.email} {...form.register('email')} />
        <Field label="Password" type="password" autoComplete="current-password" error={form.errors.password} {...form.register('password')} />
        <div className="flex items-center justify-between gap-3">
          <Checkbox label="Keep me signed in for 14 days" {...form.register('remember')} />
          <Link to="/forgot-password" className={textLink}>Forgot password?</Link>
        </div>
        <Button type="submit" busy={form.busy} className="h-11 w-full">Sign in</Button>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  useTitle('Forgot password');
  const [sentTo, setSentTo] = useState(null);
  const form = useApiForm(forgotSchema, { email: '' });
  const back = <Link to="/login" className={textLink}>Back to sign in</Link>;
  if (sentTo) return <AuthLayout title="Check your email" description={`If ${sentTo} has an account, a reset link is on its way. It works for 30 minutes.`}>{back}</AuthLayout>;
  return (
    <AuthLayout title="Reset your password" description="Enter your work email and we will send you a link.">
      <form noValidate onSubmit={form.submit(async (values) => { await request('/auth/forgot-password', { method: 'POST', body: values }); setSentTo(values.email); })} className="space-y-5">
        <FormError>{form.errors.root?.message}</FormError>
        <Field label="Email" type="email" autoComplete="username" autoFocus error={form.errors.email} {...form.register('email')} />
        <Button type="submit" busy={form.busy} className="h-11 w-full">Send reset link</Button>
        {back}
      </form>
    </AuthLayout>
  );
}

/** Both links carry the token in the address fragment, so it never reaches a server log. */
function NewPasswordPage({ path, title, description, button, notice }) {
  useTitle(title);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get('token');
  const form = useApiForm(newPasswordSchema, { password: '', confirm: '' });
  if (!token) return <AuthLayout title="This link is incomplete" description="Open the full link from your email, or ask for a new one."><Link to="/login" className={textLink}>Back to sign in</Link></AuthLayout>;
  const save = async ({ password }) => {
    const { data } = await request(path, { method: 'POST', body: { token, password } });
    navigate('/login', { replace: true, state: { email: data.email, notice } });
  };
  return (
    <AuthLayout title={title} description={description}>
      <form noValidate onSubmit={form.submit(save)} className="space-y-5">
        <FormError>{form.errors.root?.message}</FormError>
        <Field label="New password" type="password" autoComplete="new-password" autoFocus hint="At least 10 characters, with a letter and a number." error={form.errors.password} {...form.register('password')} />
        <Field label="Repeat new password" type="password" autoComplete="new-password" error={form.errors.confirm} {...form.register('confirm')} />
        <Button type="submit" busy={form.busy} className="h-11 w-full">{button}</Button>
      </form>
    </AuthLayout>
  );
}
export const ResetPasswordPage = () => <NewPasswordPage path="/auth/reset-password" title="Choose a new password" description="You will be signed out on every device." button="Save password" notice="Your password was changed. Sign in with the new one." />;
export const ActivatePage = () => <NewPasswordPage path="/auth/activate" title="Activate your account" description="Choose a password to finish setting up." button="Activate account" notice="Your account is active. Sign in to continue." />;

export function SessionExpiredPage() {
  useTitle('Session ended');
  const { state } = useLocation();
  return (
    <AuthLayout title="Your session ended" description="You were signed out after a period away, or because your access changed.">
      <Button asChild className="h-11 w-full"><Link to="/login" state={state}>Sign in again</Link></Button>
    </AuthLayout>
  );
}

const home = <Button asChild variant="outline"><Link to="/">Go to Overview</Link></Button>;
export function UnauthorizedPage() {
  useTitle('No access');
  return <EmptyState icon={LockKeyhole} title="You do not have access to this page" action={home} className="min-h-[60dvh]">Ask an administrator if you need it for your work.</EmptyState>;
}
export function NotFoundPage() {
  useTitle('Page not found');
  return <EmptyState title="This page does not exist" action={home} className="min-h-[60dvh]">The address may be mistyped, or the page may have moved.</EmptyState>;
}
