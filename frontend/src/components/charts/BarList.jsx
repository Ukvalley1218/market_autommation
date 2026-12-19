import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Horizontal bars for one measure. Longest first, cut to the ones that can be read. */
export default function BarList({ rows, label, value, unit, title, limit = 12 }) {
  const data = rows.filter((r) => r[value] != null).toSorted((a, b) => b[value] - a[value]).slice(0, limit);
  if (!data.length) return <p className="text-[13px] text-subtle">There is nothing to draw yet.</p>;
  return (
    <figure>
      <figcaption className="mb-2 text-[13px] text-subtle">{title}{data.length < rows.length && `, top ${data.length}`}</figcaption>
      <div style={{ height: data.length * 34 + 8 }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 300 }}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }} accessibilityLayer>
            <XAxis type="number" hide domain={[0, unit === '%' ? (max) => Math.max(100, max) : 'dataMax']} />
            <YAxis type="category" dataKey={label} width={150} tickLine={false} axisLine={false} tick={{ fill: 'var(--ink)', fontSize: 12 }} tickFormatter={(t) => (t?.length > 22 ? `${t.slice(0, 21)}…` : t)} />
            <Tooltip cursor={{ fill: 'var(--hover)' }} contentStyle={{ background: 'var(--elevated)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} formatter={(v) => [`${v}${unit}`, title]} />
            <Bar dataKey={value} fill="var(--chart-ready)" barSize={16} radius={[0, 4, 4, 0]} isAnimationActive={false}><LabelList dataKey={value} position="right" formatter={(v) => `${v}${unit}`} style={{ fill: 'var(--ink)', fontSize: 12 }} /></Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
