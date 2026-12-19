import { Cell, Pie, PieChart, Tooltip } from 'recharts';
import { number } from '@/utils/format';
import { STATUS_GROUPS } from '@/utils/status';

/** The list beside the ring names and counts every group, so nothing depends on colour or on hovering. */
export default function StatusDonut({ counts }) {
  const groups = STATUS_GROUPS.map((g) => ({ ...g, value: g.statuses.reduce((a, s) => a + (counts[s] ?? 0), 0) }));
  const total = groups.reduce((a, g) => a + g.value, 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
      <div className="relative" aria-hidden>
        <PieChart width={156} height={156} accessibilityLayer={false}>
          <Pie rootTabIndex={-1} data={groups.filter((g) => g.value)} dataKey="value" nameKey="label" innerRadius={54} outerRadius={76} stroke="var(--card)" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
            {groups.filter((g) => g.value).map((g) => <Cell key={g.key} fill={g.color} />)}
          </Pie>
          <Tooltip content={({ active, payload }) => (active && payload?.length ? <p className="rounded-lg border bg-elevated px-2.5 py-1.5 text-[13px] whitespace-nowrap shadow-float">{payload[0].name}: <b>{number(payload[0].value)}</b></p> : null)} wrapperStyle={{ zIndex: 10 }} />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center"><span className="font-display text-2xl leading-7 font-semibold tabular-nums">{number(total)}</span><span className="text-xs text-subtle">activities</span></div>
      </div>
      <ul className="min-w-44 flex-1 space-y-2 text-[13px]">
        {groups.map((g) => <li key={g.key} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px]" style={{ background: g.color }} aria-hidden /><span className="flex-1 text-subtle">{g.label}</span><span className="font-semibold tabular-nums">{number(g.value)}</span></li>)}
      </ul>
    </div>
  );
}
