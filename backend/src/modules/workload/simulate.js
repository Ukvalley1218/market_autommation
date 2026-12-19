/**
 * Workload simulator. Pure: it reads a workflow and seat counts and never touches real projects (BR-032).
 * Each card's effort is spread evenly over its planned days; projects go to pods in turn.
 */
export function simulate({ cards, seats, roles, pods, projects, startGap, extraPods, extraPeople, minutesPerDay, effortFactor, defaultMinutes }) {
  const horizon = Math.max(0, ...cards.map((c) => c.dueDay)) + 1 + startGap * (projects - 1);
  const podNames = [...pods, ...Array.from({ length: extraPods }, (_, i) => `Extra pod ${i + 1}`)];
  if (!podNames.length) return { days: horizon, rows: [], pods: [], totalMinutes: 0, hires: [], delayDays: 0 };
  // A hypothetical pod copies the largest seat count any real pod has for each role.
  const podSeats = (role, pod) => (pods.includes(pod) ? seats.filter((s) => s.role === role && s.pod === pod).length : Math.max(0, ...pods.map((p) => seats.filter((s) => s.role === role && s.pod === p).length)));
  const load = new Map();
  for (let p = 0; p < projects; p += 1) {
    const pod = podNames[p % podNames.length];
    for (const c of cards) {
      const shared = !seats.some((s) => s.role === c.role && s.pod);
      const key = `${c.role}|${shared ? 'Shared' : pod}`;
      const days = load.get(key) ?? load.set(key, Array(horizon).fill(0)).get(key);
      const length = Math.max(1, c.dueDay - c.startDay + 1);
      for (let d = 0; d < length; d += 1) days[c.startDay + d + p * startGap] += ((c.minutes || defaultMinutes) * effortFactor) / length;
    }
  }
  const rows = [...load].map(([key, days]) => {
    const [role, pod] = key.split('|');
    const people = (pod === 'Shared' ? seats.filter((s) => s.role === role && !s.pod).length : podSeats(role, pod)) + (extraPeople[role] ?? 0);
    const capacity = people * minutesPerDay;
    const total = days.reduce((a, b) => a + b, 0);
    const peak = Math.max(...days);
    // Work that does not fit on a day rolls to the next; what is left at the end is the delay.
    const backlog = days.reduce((left, m) => Math.max(0, left + m - capacity), 0);
    return { role, name: roles[role] ?? role, pod, people, total: Math.round(total), peak: capacity ? Math.round((peak / capacity) * 100) : null, average: capacity ? Math.round((total / (capacity * horizon)) * 100) : null, overloadedDays: days.filter((m) => m > capacity).length, needed: Math.ceil(peak / minutesPerDay - 1e-9), delayDays: capacity ? Math.ceil(backlog / capacity) : null, days: days.map((m) => (capacity ? Math.round((m / capacity) * 100) : null)) };
  }).sort((a, b) => (b.peak ?? Infinity) - (a.peak ?? Infinity));
  return {
    days: horizon, rows, totalMinutes: rows.reduce((a, r) => a + r.total, 0), hires: rows.filter((r) => r.needed > r.people).map((r) => ({ role: r.role, name: r.name, pod: r.pod, more: r.needed - r.people })),
    pods: podNames.map((pod) => ({ pod, projects: Array.from({ length: projects }, (_, i) => podNames[i % podNames.length]).filter((x) => x === pod).length, overloaded: rows.filter((r) => r.pod === pod && (r.peak === null || r.peak > 100)).length })), delayDays: Math.max(0, ...rows.map((r) => r.delayDays ?? 0)),
  };
}
