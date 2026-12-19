import { Command } from 'cmdk';
import { FileSearch, Monitor, Moon, Search, Sun } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGet } from '@/hooks/useData';
import { useCan } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { openablePages } from './navigation';
import { QUICK_CREATE } from './TopNavbar';

function Item({ icon: Icon, children, ...props }) {
  return <Command.Item {...props} onSelect={props.onSelect} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 data-[selected=true]:bg-hover dark:data-[selected=true]:bg-white/8"><Icon className="size-4 text-subtle" aria-hidden />{children}</Command.Item>;
}
const groupClass = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-subtle';

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, setTheme } = useUi();
  const can = useCan();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { const t = setTimeout(() => setQuery(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  useEffect(() => { if (!paletteOpen) setText(''); }, [paletteOpen]);
  const found = useGet(paletteOpen && query.length > 1 && '/search', { q: query }, { placeholderData: undefined });
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(!useUi.getState().paletteOpen); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPaletteOpen]);
  const run = (action) => () => { setPaletteOpen(false); action(); };
  return (
    <Dialog.Root open={paletteOpen} onOpenChange={setPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade bg-slate-950/45" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 animate-in overflow-hidden rounded-2xl border bg-elevated shadow-float">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Command loop label="Search">
            <div className="flex items-center gap-3 border-b px-4"><Search className="size-4 text-subtle" aria-hidden /><Command.Input autoFocus value={text} onValueChange={setText} placeholder="Search projects, tasks, people, pages" className="h-13 flex-1 bg-transparent outline-none placeholder:text-subtle" /></div>
            <Command.List className="max-h-[60dvh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-8 text-center text-subtle">{found.isFetching ? 'Searching' : 'Nothing matches that. Try another word.'}</Command.Empty>
              {/* Results already match, so the list must not filter them again. */}
              {found.data?.map((g) => <Command.Group key={g.label} heading={g.label} forceMount className={groupClass}>{g.items.map((r) => <Item key={r.id} icon={FileSearch} forceMount value={`${g.label} ${r.id}`} onSelect={run(() => navigate(r.link))}><span className="min-w-0 flex-1 truncate">{r.title}</span><span className="truncate text-[13px] text-subtle">{r.subtitle}</span></Item>)}</Command.Group>)}
              <Command.Group heading="Pages" className={groupClass}>{openablePages(can).map((p) => <Item key={p.to} icon={p.icon} onSelect={run(() => navigate(p.to))}>{p.label}</Item>)}</Command.Group>
              <Command.Group heading="Actions" className={groupClass}>
                {QUICK_CREATE.filter((q) => can(q.permission)).map((q) => <Item key={q.to} icon={q.icon} onSelect={run(() => navigate(q.to))}>{q.label}</Item>)}
                <Item icon={Sun} onSelect={run(() => setTheme('light'))}>Use light theme</Item>
                <Item icon={Moon} onSelect={run(() => setTheme('dark'))}>Use dark theme</Item>
                <Item icon={Monitor} onSelect={run(() => setTheme('system'))}>Use device theme</Item>
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
