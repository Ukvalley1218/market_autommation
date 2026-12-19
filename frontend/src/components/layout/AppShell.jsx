import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Component, Suspense, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '@/components/feedback/States';
import { Guide } from '@/components/guide/Guide';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Display';
import { CommandPalette } from './CommandPalette';
import { Brand, Sidebar, SidebarNav } from './Sidebar';
import { TopNavbar } from './TopNavbar';

const PageLoading = () => <div role="status" className="space-y-4"><span className="sr-only">Loading</span><Skeleton className="h-9 w-56" /><Skeleton className="h-72 rounded-card" /></div>;

/** A fault on one page leaves the menu usable. Opening another page clears it. */
class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="rounded-card border bg-card"><ErrorState title="This page stopped working" error={{ message: 'Your saved work is safe. Reload the page, or open another one.' }} onRetry={() => window.location.reload()} /></div>;
  }
}

export function AppShell() {
  const { pathname } = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-control bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <Sidebar />
      <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 animate-fade bg-slate-950/45 lg:hidden" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] animate-drawer-left flex-col bg-sidebar shadow-float lg:hidden">
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <div className="flex h-16 items-center justify-between border-b pr-3 pl-5"><Brand /><Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close navigation"><X /></Button></Dialog.Close></div>
            <SidebarNav onNavigate={() => setNavOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNavbar onOpenNav={() => setNavOpen(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1560px] flex-1 p-4 outline-none sm:p-6"><PageBoundary key={pathname}><Suspense fallback={<PageLoading />}><Outlet /></Suspense></PageBoundary></main>
      </div>
      <CommandPalette />
      <Guide />
    </div>
  );
}
