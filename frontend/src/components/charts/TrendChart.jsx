import { CartesianGrid, ComposedChart, Area, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { day } from '@/utils/format';

const SERIES = [{ key: 'completed', label: 'Completed', color: 'var(--chart-done)' }, { key: 'due', label: 'Due', color: 'var(--chart-ready)' }];

function TrendTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border bg-elevated px-3 py-2 text-[13px] shadow-float">
      <p className="mb-1 font-medium">{day(label, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
      {SERIES.map((s) => (
        <p key={s.key} className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: s.color }} /><span className="flex-1 text-subtle">{s.label}</span><span className="font-semibold tabular-nums">{payload[0].payload[s.key]}</span></p>
      ))}
    </div>
  );
}

export function ChartLegend({ items }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-subtle">{items.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: s.color }} aria-hidden />{s.label}</li>)}</ul>;
}

export default function TrendChart({ days }) {
  return (
    <div>
      <ChartLegend items={SERIES} />
      <div className="mt-3 h-60">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 240 }}>
          <ComposedChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={(d) => day(d)} tickLine={false} axisLine={false} minTickGap={28} tick={{ fill: 'var(--subtle)', fontSize: 12 }} tickMargin={8} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--subtle)', fontSize: 12 }} />
            <Tooltip content={<TrendTooltip />} cursor={{ stroke: 'var(--faint)', strokeWidth: 1 }} />
            <Area dataKey="completed" stroke={SERIES[0].color} strokeWidth={2} fill={SERIES[0].color} fillOpacity={0.1} activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
            <Line dataKey="due" stroke={SERIES[1].color} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
