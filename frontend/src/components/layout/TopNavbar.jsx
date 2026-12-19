import { Bell, Building2, CalendarPlus, ChevronRight, CircleHelp, FolderPlus, LogOut, Menu as MenuIcon, Monitor, Moon, Plus, Search, Sun, UserPlus, UserRound, Video } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { useGuideActions } from '@/components/guide/Guide';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Display';
import { NotificationText, useOpenNotification } from '@/features/communication/NotificationText';
import { useGet } from '@/hooks/useData';
import { Menu, MenuChoices, MenuItem, MenuSeparator } from '@/components/ui/Overlay';
import { signOut } from '@/services/api';
import { useCan, useUser } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { crumbsFor } from './navigation';

const THEMES = [{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor }];

function Breadcrumbs() {
  const crumbs = crumbsFor(useLocation().pathname);
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-[13px]">
        {crumbs.map((c, i) => <li key={c.label} className={i < crumbs.length - 1 ? 'hidden items-center gap-1.5 text-subtle sm:flex' : 'truncate font-medium'} aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c.to ? <Link to={c.to} className="hover:text-ink hover:underline">{c.label}</Link> : c.label}{i < crumbs.length - 1 && <ChevronRight className="size-3.5" aria-hidden />}</li>)}
      </ol>
    </nav>
  );
}

/** Things people start from anywhere. Each opens the form on its own page. */
export const QUICK_CREATE = [
  { label: 'New project', icon: FolderPlus, to: '/projects/new', permission: 'projects.create' }, { label: 'Add client', icon: Building2, to: '/clients?new=1', permission: 'clients.create' }, { label: 'Plan a meeting', icon: Video, to: '/meetings?new=1', permission: 'meetings.create' },
  { label: 'Ask for time off', icon: CalendarPlus, to: '/availability?new=1', permission: 'availability.edit' }, { label: 'Invite a person', icon: UserPlus, to: '/users?invite=1', permission: 'users.create' },
];

function NotificationBell() {
  const { data = [], meta } = useGet('/notifications', { pageSize: 6 }, { refetchInterval: 60_000 });
  const open = useOpenNotification();
  const navigate = useNavigate();
  const unread = meta?.unread ?? 0;
  return (
    <Menu label="Notifications" trigger={<Button variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className="relative"><Bell />{unread > 0 && <span aria-hidden className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger-solid px-1 text-[10px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}</Button>}>
      <div className="w-80 max-w-[calc(100vw-2rem)]">
        <p className="px-2.5 py-2 font-semibold">Notifications</p>
        {data.length ? data.map((n) => <MenuItem key={n.id} onSelect={() => open(n)}><NotificationText item={n} compact /></MenuItem>) : <p className="px-2.5 pb-3 text-[13px] text-subtle">You are up to date.</p>}
        <MenuSeparator />
        <MenuItem onSelect={() => navigate('/inbox')}>Open inbox</MenuItem>
      </div>
    </Menu>
  );
}

export function TopNavbar({ onOpenNav }) {
  const user = useUser();
  const can = useCan();
  const navigate = useNavigate();
  const { theme, setTheme, setPaletteOpen } = useUi();
  const ThemeIcon = THEMES.find((t) => t.value === theme).icon;
  const guide = useGuideActions();
  const leave = () => signOut().then(() => navigate('/login'), (err) => toast.error(err.message));
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-card px-4 sm:px-6">
      <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={onOpenNav} aria-label="Open navigation"><MenuIcon /></Button>
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <button type="button" onClick={() => setPaletteOpen(true)} data-guide="search" aria-keyshortcuts="Control+K" className="flex h-10 items-center gap-2 rounded-control px-2.5 text-[13px] text-subtle hover:bg-hover md:w-64 md:border md:bg-canvas pointer-coarse:h-11">
          <Search className="size-4" aria-hidden /><span className="sr-only flex-1 text-left md:not-sr-only">Search</span><kbd aria-hidden className="hidden rounded-md border bg-card px-1.5 font-sans text-[11px] md:inline">Ctrl K</kbd>
        </button>
        {QUICK_CREATE.some((q) => can(q.permission)) && (
          <Menu label="Create" trigger={<Button size="icon" aria-label="Create"><Plus /></Button>}>
            {QUICK_CREATE.filter((q) => can(q.permission)).map((q) => <MenuItem key={q.to} icon={q.icon} onSelect={() => navigate(q.to)}>{q.label}</MenuItem>)}
          </Menu>
        )}
        <NotificationBell />
        <span className="hidden sm:block">
          <Menu label="Guide" trigger={<Button variant="ghost" size="icon" aria-label="Guide"><CircleHelp /></Button>}>
            {guide.map((g) => <MenuItem key={g.label} onSelect={g.run}>{g.label}</MenuItem>)}
          </Menu>
        </span>
        <Menu label="Theme" trigger={<Button variant="ghost" size="icon" aria-label="Change theme"><ThemeIcon /></Button>}>
          <MenuChoices value={theme} onChange={setTheme} options={THEMES} />
        </Menu>
        <Menu label="Account" trigger={<button type="button" aria-label="Open account menu" className="rounded-full p-0.5 hover:bg-hover pointer-coarse:p-1"><Avatar name={user.name} /></button>}>
          <div className="px-2.5 py-2"><p className="font-medium">{user.name}</p><p className="text-xs text-subtle">{user.roles.map((r) => r.name).join(', ')}</p></div>
          <MenuSeparator />
          <MenuItem icon={UserRound} onSelect={() => navigate('/profile')}>Profile & security</MenuItem>
          <div className="sm:hidden">{guide.map((g) => <MenuItem key={g.label} icon={CircleHelp} onSelect={g.run}>{g.label}</MenuItem>)}</div>
          <MenuItem icon={LogOut} onSelect={leave}>Sign out</MenuItem>
        </Menu>
      </div>
    </header>
  );
}
