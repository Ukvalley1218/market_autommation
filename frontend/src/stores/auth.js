import { create } from 'zustand';

/** status: loading | anonymous | authenticated | expired | offline */
export const useAuth = create(() => ({ status: 'loading', user: null }));
export const useUser = () => useAuth((s) => s.user);
/** Hides what a person cannot use. The API enforces the same permissions on every request. */
export const useCan = () => {
  const permissions = useAuth((s) => s.user?.permissions);
  return (permission) => !permission || Boolean(permissions?.[permission]);
};
