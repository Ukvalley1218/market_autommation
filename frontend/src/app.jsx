import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Tooltip } from 'radix-ui';
import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { LiveUpdates } from '@/hooks/LiveUpdates';
import { useApplyTheme } from '@/hooks/useTheme';
import { AppRoutes } from '@/routes/AppRoutes';
import { useAuth } from '@/stores/auth';
import { useUi } from '@/stores/ui';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: (count, err) => count < 2 && !(err.status >= 400 && err.status < 500) } },
});

export function App() {
  useApplyTheme();
  const theme = useUi((s) => s.theme);
  const userId = useAuth((s) => s.user?.id);
  // One person's records must never appear for the next person on the same device.
  useEffect(() => () => queryClient.clear(), [userId]);
  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={250}>
        <BrowserRouter><LiveUpdates /><AppRoutes /></BrowserRouter>
        <Toaster theme={theme} position="bottom-right" toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 12 } }} />
      </Tooltip.Provider>
    </QueryClientProvider>
  );
}
