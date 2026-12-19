import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Sparkline } from '@/components/charts/Sparkline';
import { cn } from '@/utils/cn';

const tones = {
  teal: 'bg-teal-100 text-teal-800 dark:bg-teal-400/15 dark:text-teal-300', indigo: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-400/15 dark:text-blue-300', green: 'bg-green-100 text-green-800 dark:bg-green-400/15 dark:text-green-300',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300', red: 'bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-300',
  violet: 'bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300', slate: 'bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300',
};

/** `change` is a percentage against the earlier period; leave it null when there is no earlier data. */
export function MetricCard({ icon: Icon, tone = 'teal', label, value, note, change = null, changeLabel, spark, onOpen }) {
  const Tag = onOpen ? 'button' : 'div';
  const Arrow = change >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Tag type={onOpen ? 'button' : undefined} onClick={onOpen} className={cn('flex min-w-0 flex-col rounded-card border bg-card p-4 text-left shadow-card', onOpen && 'transition-colors duration-150 hover:border-primary/50')}>
      <span className="flex w-full items-start justify-between gap-2">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-[10px]', tones[tone])}><Icon className="size-4.5" aria-hidden /></span>
        {spark && <Sparkline values={spark} />}
      </span>
      <span className="mt-3 font-display text-[28px] leading-9 font-semibold tabular-nums">{value}</span>
      <span className="text-[13px] font-medium">{label}</span>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-subtle">
        {change !== null && <span className="inline-flex items-center font-semibold text-ink"><Arrow className={cn('size-3.5', change >= 0 ? 'text-success' : 'text-danger')} aria-hidden />{Math.abs(change)}%<span className="sr-only">{change >= 0 ? ' up' : ' down'}</span></span>}
        <span>{change !== null ? changeLabel : note}</span>
      </span>
    </Tag>
  );
}
