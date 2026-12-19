/* Workflow rules as pure functions. The service loads records, calls these and saves the result. */

export const CLEARED = ['completed', 'skipped'];
const isCleared = (card) => CLEARED.includes(card.status);

/**
 * Which cards open or close, and which stages are cleared.
 * A card opens when every earlier stage is cleared (BR-014) and every prerequisite is completed or skipped (BR-009, BR-011).
 * Deferred cards satisfy nothing (BR-013). Work already started is never pulled back (BR-027).
 */
export function evaluate(cards, stages, { requireSignOff = false } = {}) {
  const byId = new Map(cards.map((c) => [String(c._id), c]));
  const ordered = stages.toSorted((a, b) => a.order - b.order);
  const cleared = new Map(ordered.map((s) => [s.order, true]));
  for (const c of cards) if (!isCleared(c)) cleared.set(c.stage.order, false);
  let open = true;
  const states = ordered.map((s) => {
    const isOpen = open;
    const done = cleared.get(s.order);
    open = open && done && (!requireSignOff || Boolean(s.signedOffAt));
    return { order: s.order, isOpen, isCleared: isOpen && done, awaitsSignOff: isOpen && done && requireSignOff && !s.signedOffAt };
  });
  const openStages = new Set(states.filter((s) => s.isOpen).map((s) => s.order));
  const canStart = (c) => openStages.has(c.stage.order) && (c.dependsOn ?? []).every((d) => { const card = byId.get(String(d)); return !card || isCleared(card); });
  const current = states.find((s) => s.isOpen && !s.isCleared) ?? states.find((s) => s.awaitsSignOff) ?? states.at(-1);
  return {
    open: cards.filter((c) => c.status === 'waiting' && canStart(c)).map((c) => c._id),
    close: cards.filter((c) => c.status === 'ready' && !canStart(c)).map((c) => c._id),
    stages: states, currentOrder: current?.order ?? null, isFinished: states.length > 0 && states.every((s) => s.isCleared && !s.awaitsSignOff),
  };
}

/** Why a waiting card cannot start yet. */
export function blockers(card, cards, stages, options) {
  const byId = new Map(cards.map((c) => [String(c._id), c]));
  const state = evaluate(cards, stages, options).stages.find((s) => s.order === card.stage.order);
  return { stageLocked: !state?.isOpen, tasks: (card.dependsOn ?? []).map((d) => byId.get(String(d))).filter((c) => c && !isCleared(c)) };
}

/** Everything that follows from a card, nearest first. */
export function downstream(cardId, cards) {
  const next = new Map();
  for (const c of cards) for (const d of c.dependsOn ?? []) next.set(String(d), [...(next.get(String(d)) ?? []), c]);
  const seen = new Set([String(cardId)]), found = [];
  for (let queue = [String(cardId)]; queue.length;) {
    for (const c of next.get(queue.shift()) ?? []) if (!seen.has(String(c._id))) { seen.add(String(c._id)); found.push(c); queue.push(String(c._id)); }
  }
  return found;
}

/**
 * Every action on a card: the statuses it starts from, where it leads, the permission needed and who may do it.
 * `by` is manager (through the permission's scope), assignee or checker (that person only).
 */
export const ACTIONS = {
  assign: { label: 'Assign', from: ['ready'], to: 'assigned', permission: 'tasks.assign', by: 'manager' },
  take_back: { label: 'Take back', from: ['assigned'], to: 'ready', permission: 'tasks.assign', by: 'manager' },
  start: { label: 'Start work', from: ['assigned', 'changes_required'], to: 'in_progress', permission: 'tasks.submit', by: 'assignee' },
  submit: { label: 'Submit for review', from: ['in_progress'], to: 'submitted', permission: 'tasks.submit', by: 'assignee' },
  approve: { label: 'Approve', from: ['submitted'], to: 'checker_approved', permission: 'reviews.approve', by: 'checker' },
  request_changes: { label: 'Request changes', from: ['submitted'], to: 'changes_required', permission: 'reviews.reject', by: 'checker', needsReason: true },
  complete: { label: 'Mark done', from: ['checker_approved'], to: 'completed', permission: 'tasks.complete', by: 'manager' },
  complete_external: { label: 'Record as done elsewhere', from: ['ready', 'assigned', 'in_progress'], to: 'completed', permission: 'tasks.complete', by: 'manager', needsReason: true },
  skip: { label: 'Skip', from: ['waiting', 'ready', 'assigned', 'in_progress', 'deferred'], to: 'skipped', permission: 'tasks.skip', by: 'manager', needsReason: true },
  undo_skip: { label: 'Undo skip', from: ['skipped'], to: 'waiting', permission: 'tasks.skip', by: 'manager' },
  defer: { label: 'Do later', from: ['waiting', 'ready', 'assigned'], to: 'deferred', permission: 'tasks.defer', by: 'manager', needsReason: true },
  bring_back: { label: 'Bring back', from: ['deferred'], to: 'waiting', permission: 'tasks.defer', by: 'manager' },
  reopen: { label: 'Reopen', from: ['completed'], to: 'assigned', permission: 'tasks.complete', by: 'manager', needsReason: true },
};

/** Progress of a checklist. `leaves` are the subtasks at the bottom of the tree. */
export function checklist(leaves) {
  const active = leaves.filter((l) => l.status !== 'skipped');
  const ticked = active.filter((l) => l.ticked).length;
  return { total: active.length, ticked, isDone: ticked === active.length };
}
