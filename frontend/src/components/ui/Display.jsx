import { cn } from '@/utils/cn';
import { initials } from '@/utils/format';
import { statusOf } from '@/utils/status';

export function StatusBadge({ status, className }) {
  const { label, color } = statusOf(status);
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap', className)} style={{ backgroundColor: `${color}14`, borderColor: `${color}40` }}>
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />{label}
    </span>
  );
}

export const Pill = ({ className, ...props }) => <span className={cn('inline-flex h-6 items-center rounded-full bg-hover px-2.5 text-xs font-medium text-ink', className)} {...props} />;

const tones = ['bg-teal-100 text-teal-900', 'bg-indigo-100 text-indigo-900', 'bg-amber-100 text-amber-900', 'bg-sky-100 text-sky-900', 'bg-rose-100 text-rose-900', 'bg-violet-100 text-violet-900'];
export function Avatar({ name = '', className }) {
  const tone = tones[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % tones.length];
  return <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold', tone, className)}>{initials(name)}</span>;
}

export function AvatarGroup({ names, max = 4 }) {
  if (!names.length) return <span className="text-xs text-subtle">No team yet</span>;
  const extra = names.length - max;
  return (
    <div className="flex -space-x-2" role="img" aria-label={`Team: ${names.join(', ')}`} title={names.join(', ')}>
      {names.slice(0, max).map((n) => <Avatar key={n} name={n} className="size-7 text-[10px] ring-2 ring-card" />)}
      {extra > 0 && <span aria-hidden className="grid size-7 place-items-center rounded-full bg-hover text-[10px] font-semibold ring-2 ring-card">+{extra}</span>}
    </div>
  );
}

export function ProgressBar({ value, label, marker, tone = 'bg-chart', className }) {
  return (
    <div role="progressbar" aria-valuenow={Math.min(100, value)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={cn('relative h-2 rounded-full bg-primary/15', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-250', tone === 'bg-chart' ? 'bg-accent' : tone)} style={{ width: `${Math.min(100, value)}%` }} />
      {marker != null && <span aria-hidden className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded bg-ink" style={{ left: `${marker}%` }} />}
    </div>
  );
}

export function ProgressRing({ value, size = 132, stroke = 12, label, children }) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-primary/15" />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - value / 100)} className="stroke-accent transition-[stroke-dashoffset] duration-250" />}
      </svg>
      <div className="absolute text-center">{children}</div>
    </div>
  );
}

export const Skeleton = ({ className }) => <div aria-hidden className={cn('animate-pulse rounded-lg bg-hover', className)} />;
