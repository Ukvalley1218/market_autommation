/** Dashboard formulas, kept pure so they can be tested. Documented in docs/BUSINESS_RULES.md (BR-030). */
export const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

/** Completed and skipped stay distinguishable (BR-025): completion counts real work, clearance counts what unlocks stages. */
export function progressOf(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const completed = counts.completed ?? 0;
  const skipped = counts.skipped ?? 0;
  return { total, completed, skipped, completion: percent(completed, total), clearance: percent(completed + skipped, total) };
}

/** Share of the schedule that has passed, 0-100. Null without both dates. */
export function plannedProgress({ startDate, expectedCompletionDate }, now) {
  if (!startDate || !expectedCompletionDate || expectedCompletionDate <= startDate) return null;
  return Math.min(100, Math.max(0, Math.round(((now - startDate) / (expectedCompletionDate - startDate)) * 100)));
}

/** Provisional thresholds: docs/OPEN_DECISIONS.md (D-06). */
export function healthOf({ status, expectedCompletionDate, pending, overdue, completion, planned }, today) {
  if (status === 'on_hold') return 'paused';
  if (status === 'completed') return 'on_track';
  const overdueShare = pending ? overdue / pending : 0;
  if ((pending && expectedCompletionDate && expectedCompletionDate < today) || overdueShare >= 0.2) return 'off_track';
  if (overdueShare >= 0.08 || (planned !== null && planned - completion > 15)) return 'at_risk';
  return 'on_track';
}

/** Change against the earlier period, or null when there is no earlier data to compare with. */
export const trend = (current, previous) => (previous ? Math.round(((current - previous) / previous) * 100) : null);
