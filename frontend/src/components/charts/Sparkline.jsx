export function Sparkline({ values, width = 72, height = 28 }) {
  const max = Math.max(...values, 1);
  const x = (i) => 3 + (i * (width - 6)) / Math.max(1, values.length - 1);
  const y = (v) => height - 3 - (v / max) * (height - 6);
  return (
    <svg width={width} height={height} aria-hidden>
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="var(--faint)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1))} r="3" fill="var(--accent)" />
    </svg>
  );
}
