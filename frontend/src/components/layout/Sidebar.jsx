import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Tip } from '@/components/ui/Overlay';
import { useCan } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { cn } from '@/utils/cn';
import { visibleNavigation } from './navigation';

export function Brand({ compact }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt={compact ? 'Growth Valley' : ''} className="size-9" />
      {!compact && <span className="font-display text-[15px] font-bold">Growth Valley</span>}
    </span>
  );
}

const row = 'flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13.5px] pointer-coarse:h-11';

function NavItem({ item, compact, onNavigate }) {
  const Icon = item.icon;
  return (
    <Tip content={compact ? item.label : null} side="right">
      <NavLink to={item.to} end={item.to === '/'} onClick={onNavigate} aria-label={compact ? item.label : undefined}
        className={({ isActive }) => cn(row, 'font-medium transition-colors duration-150', compact && 'justify-center px-0', isActive ? 'bg-primary-soft text-primary-text' : 'text-ink hover:bg-hover')}>
        <Icon className="size-4.5 shrink-0" aria-hidden />{!compact && <span className="truncate">{item.label}</span>}
      </NavLink>
    </Tip>
  );
}

function NavGroup({ group, compact, onNavigate }) {
  const closed = useUi((s) => s.closedGroups[group.title]) ?? false;
  const setGroupClosed = useUi((s) => s.setGroupClosed);
  if (compact) return <li className="space-y-0.5 border-b py-2 last:border-0">{group.items.map((i) => <NavItem key={i.label} item={i} compact />)}</li>;
  return (
    <li>
      <button type="button" aria-expanded={!closed} onClick={() => setGroupClosed(group.title, !closed)} className="flex h-9 w-full items-center justify-between rounded-control px-2.5 text-left text-xs font-semibold text-subtle hover:text-ink pointer-coarse:h-11">
        {group.title}<ChevronDown className={cn('size-3.5 transition-transform duration-200', closed && '-rotate-90')} aria-hidden />
      </button>
      <div className={cn('grid transition-[grid-template-rows] duration-200', closed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]')}>
        <ul className={cn('min-h-0 space-y-0.5 overflow-hidden', closed && 'invisible')}>{group.items.map((i) => <li key={i.label}><NavItem item={i} onNavigate={onNavigate} /></li>)}</ul>
      </div>
    </li>
  );
}

export function SidebarNav({ compact, onNavigate }) {
  const can = useCan();
  return <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-3"><ul className={compact ? '' : 'space-y-2'}>{visibleNavigation(can).map((g) => <NavGroup key={g.title} group={g} compact={compact} onNavigate={onNavigate} />)}</ul></nav>;
}

export function Sidebar() {
  const compact = useUi((s) => s.sidebarCollapsed);
  const toggle = useUi((s) => s.toggleSidebar);
  const label = compact ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 lg:flex', compact ? 'w-[72px]' : 'w-[260px]')}>
      <div className={cn('flex h-16 shrink-0 items-center border-b px-5', compact && 'justify-center px-0')}><Brand compact={compact} /></div>
      <SidebarNav compact={compact} />
      <div className={cn('border-t p-3', compact && 'flex justify-center')}>
        <Tip content={compact ? label : null} side="right">
          <Button variant="ghost" size={compact ? 'icon' : 'sm'} onClick={toggle} aria-label={label} className={cn(!compact && 'w-full justify-start px-2.5')}>{compact ? <PanelLeftOpen /> : <><PanelLeftClose />Collapse</>}</Button>
        </Tip>
      </div>
    </aside>
  );
}
