import { Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { inputClass } from './Field';

/** Search box that waits for a pause in typing. Leaving it searches at once, so a late search never undoes the next click. */
export function SearchInput({ value = '', onChange, label = 'Search', className }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  useEffect(() => { if (value !== sent.current) { sent.current = value; setText(value); } }, [value]);
  const send = () => { if (text !== sent.current) { sent.current = text; onChange(text); } };
  useEffect(() => {
    if (text === sent.current) return undefined;
    const timer = setTimeout(() => { if (text !== sent.current) { sent.current = text; onChange(text); } }, 300);
    return () => clearTimeout(timer);
  }, [text, onChange]);
  return (
    <div className={cn('relative min-w-48 flex-1 sm:max-w-72', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} onBlur={send} aria-label={label} placeholder={label} className={cn(inputClass, 'h-10 pl-9 pointer-coarse:h-11')} />
    </div>
  );
}

/** Compact filter. The first choice shows everything. */
export function FilterSelect({ label, value = '', onChange, options, all = `All ${label.toLowerCase()}`, className }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, 'h-10 w-auto max-w-56 pr-8 pointer-coarse:h-11', className)}>
      {all && <option value="">{all}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Tabs with arrow-key movement. `tabs` is [{ key, label, count }]. */
export function Tabs({ tabs, value, onChange, label, className }) {
  const id = useId();
  const move = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.key === value) + step + tabs.length) % tabs.length];
    onChange(next.key);
    document.getElementById(`${id}-${next.key}`)?.focus();
  };
  return (
    <div role="tablist" tabIndex={-1} aria-label={label} onKeyDown={move} className={cn('flex gap-1 overflow-x-auto border-b', className)}>
      {tabs.map((t) => (
        <button key={t.key} id={`${id}-${t.key}`} type="button" role="tab" aria-selected={t.key === value} tabIndex={t.key === value ? 0 : -1} onClick={() => onChange(t.key)}
          className={cn('-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-[13.5px] font-medium outline-offset-[-2px]', t.key === value ? 'border-primary text-primary-text' : 'border-transparent text-on-canvas hover:text-ink')}>
          {t.label}{t.count != null && <span className="rounded-full bg-hover px-1.5 text-xs text-ink tabular-nums">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Switches between ways of showing the same records. */
export function ViewSwitch({ views, value, onChange, label = 'View' }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-control border bg-card p-0.5">
      {views.map(({ key, label: text, icon: Icon }) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cn('flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium pointer-coarse:h-10', value === key ? 'bg-primary-soft text-primary-text' : 'text-subtle hover:text-ink')}>
          {Icon && <Icon className="size-4" aria-hidden />}<span className={Icon && 'hidden sm:inline'}>{text}</span>{Icon && <span className="sr-only sm:hidden">{text}</span>}
        </button>
      ))}
    </div>
  );
}

/** Label and value pairs. Empty values are shown as such rather than hidden. */
export function Details({ items, className }) {
  return <dl className={cn('grid gap-x-6 gap-y-4 sm:grid-cols-2', className)}>{items.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[13px] text-subtle">{label}</dt><dd className="mt-0.5 break-words">{value || value === 0 ? value : <span className="text-subtle">Not set</span>}</dd></div>)}</dl>;
}
