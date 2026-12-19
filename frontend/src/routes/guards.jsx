import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '@/components/feedback/States';
import { Brand } from '@/components/layout/Sidebar';
import { UnauthorizedPage } from '@/features/auth/pages';
import { restoreSession } from '@/services/api';
import { useAuth, useCan } from '@/stores/auth';

/** Holds every route until the session is known, so no page flashes before a redirect. */
export function SessionGate() {
  const status = useAuth((s) => s.status);
  if (status === 'loading') return <div role="status" className="grid min-h-dvh place-items-center"><span className="animate-pulse"><Brand /></span><span className="sr-only">Loading</span></div>;
  if (status === 'offline') return <main className="grid min-h-dvh place-items-center"><ErrorState title="Growth Valley cannot be reached" error={{ message: 'The server is not responding. Check your connection and try again.' }} onRetry={restoreSession} /></main>;
  return <Outlet />;
}

export function RequireSession() {
  const status = useAuth((s) => s.status);
  const { pathname, search } = useLocation();
  if (status === 'authenticated') return <Outlet />;
  return <Navigate to={status === 'expired' ? '/session-expired' : '/login'} replace state={{ from: pathname + search }} />;
}

export function PermissionGuard({ permission, children }) {
  return useCan()(permission) ? children : <UnauthorizedPage />;
}
