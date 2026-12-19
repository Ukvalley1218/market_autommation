import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Display';
import { cn } from '@/utils/cn';
import { day, hours } from '@/utils/format';

const step = (load) => {
  if (load === null) return 'bg-hover text-subtle';
  if (load === 0) return 'bg-hover text-subtle';
  if (load <= 50) return 'bg-accent/15';
  if (load <= 100) return 'bg-accent/35';
  return 'bg-warning/30 font-semibold ring-1 ring-warning ring-inset';
};
const LEGEND = [['bg-accent/15', 'Up to 50%'], ['bg-accent/35', '51–100%'], ['bg-warning/30 ring-1 ring-warning ring-inset', 'Over capacity']];

export function WorkloadHeatmap({ days, people, limit = 8 }) {
  const [all, setAll] = useState(false);
  const sorted = [...people].sort((a, b) => (b.utilization ?? -1) - (a.utilization ?? -1));
  const shown = all ? sorted : sorted.slice(0, limit);
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle">{LEGEND.map(([c, l]) => <li key={l} className="flex items-center gap-1.5"><span className={cn('size-3 rounded', c)} aria-hidden />{l}</li>)}</ul>
      <div className="relative -mx-1 overflow-x-auto px-1" tabIndex={0} role="region" aria-label="Workload by person and day">
        <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-[13px]">
          <thead><tr className="text-xs text-subtle"><th scope="col" className="text-left font-medium">Person</th>{days.map((d) => <th key={d} scope="col" className="font-medium">{day(d, { weekday: 'short', day: 'numeric' })}</th>)}<th scope="col" className="text-right font-medium">Total</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="max-w-44 pr-2 text-left font-normal"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-xs text-subtle">{p.designation}</span></th>
                {p.availability !== 'available'
                  ? <td colSpan={days.length} className="h-10 rounded-lg bg-hover px-3"><StatusBadge status={p.availability} className="bg-card" />{p.planned > 0 && <span className="ml-2 text-xs">{hours(p.planned)} still planned</span>}</td>
                  : p.days.map((d, i) => <td key={days[i]} title={`${p.name}, ${day(days[i])}: ${hours(d.minutes)} planned`} className={cn('h-10 rounded-lg text-center tabular-nums', step(d.load))}>{d.load ? `${d.load}%` : '–'}</td>)}
                <td className="pl-2 text-right font-semibold tabular-nums">{p.utilization === null ? '–' : `${p.utilization}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {people.length > limit && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${people.length} people`}</Button>}
    </div>
  );
}
