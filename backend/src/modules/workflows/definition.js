import { z } from 'zod';

/* Reading and checking workflow definitions. Pure functions: no database. The file format is in docs/WORKFLOW_ENGINE.md. */
export const MAX_DEPTH = 4;
const text = (max) => z.string().trim().max(max);
const key = z.string().trim().min(1).max(120);
export const PROJECT_STATUS_FOR_STAGE = ['onboarding', 'active', 'under_review', 'go_live', 'ongoing'];

const detail = {
  title: text(300).min(1), description: text(5000).optional(), executionRole: text(20).toUpperCase().optional(), checkerRole: text(20).toUpperCase().optional(),
  estimatedMinutes: z.number().int().min(0).max(100_000).optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  requiredReport: text(1000).optional(), evidenceRequired: z.boolean().optional(), acceptanceCriteria: z.array(text(1000)).max(50).optional(), optional: z.boolean().optional(),
  startDay: z.number().int().min(0).max(3650).optional(), dueDay: z.number().int().min(0).max(3650).optional(), dependsOn: z.array(key).max(200).optional(),
};
const importedTask = z.object({ key: key.optional(), ...detail, get subtasks() { return z.array(importedTask).optional(); } });
const stage = z.object({ key: key.optional(), title: text(200).min(1), dayStart: z.number().int().min(0).default(0), dayEnd: z.number().int().min(0).optional(), projectStatus: z.enum(PROJECT_STATUS_FOR_STAGE).optional() });
const workstream = z.object({ key: key.optional(), title: text(200).min(1), service: text(100).optional() });
const importFile = z.object({ stages: z.array(stage.extend({ workstreams: z.array(workstream.extend({ tasks: z.array(importedTask) })) })).min(1) });

/** The shape the builder saves. */
export const definitionBody = z.object({
  stages: z.array(stage.extend({ key, dayEnd: z.number().int().min(0), workstreams: z.array(workstream.extend({ key })) })).max(60),
  nodes: z.array(z.object({ key, parentKey: key.nullish(), stageKey: key, workstreamKey: key, order: z.number().int().default(0), ...detail })).max(20_000),
});

/** Nested import file -> { stages, nodes }, or { problems } when the file cannot be read. */
export function readImport(json) {
  const parsed = importFile.safeParse(json);
  if (!parsed.success) {
    return { problems: parsed.error.issues.slice(0, 200).map((i) => ({ level: 'error', code: 'missing_field', at: i.path.join('.'), message: i.message })) };
  }
  const nodes = [];
  const stages = parsed.data.stages.map((s, si) => {
    const stageKey = s.key ?? `S${si + 1}`;
    const workstreams = s.workstreams.map((w, wi) => {
      const workstreamKey = w.key ?? `${stageKey}.W${wi + 1}`;
      const walk = (tasks, parentKey, prefix) => tasks.forEach((t, i) => {
        const { subtasks = [], ...rest } = t;
        const own = t.key ?? `${prefix}.${i + 1}`;
        nodes.push({ ...rest, key: own, parentKey, stageKey, workstreamKey, order: i });
        walk(subtasks, own, own);
      });
      walk(w.tasks, null, workstreamKey);
      return { key: workstreamKey, title: w.title, service: w.service };
    });
    return { key: stageKey, title: s.title, dayStart: s.dayStart, dayEnd: s.dayEnd ?? s.dayStart, projectStatus: s.projectStatus, workstreams };
  });
  return { stages, nodes, problems: [] };
}

export function toExport({ stages, nodes }) {
  const children = Map.groupBy(nodes, (n) => n.parentKey ?? `ws:${n.workstreamKey}`);
  const nest = (id) => (children.get(id) ?? []).toSorted((a, b) => a.order - b.order).map(({ parentKey: _p, stageKey: _s, workstreamKey: _w, order: _o, ...n }) => {
    const subtasks = nest(n.key);
    return subtasks.length ? { ...n, subtasks } : n;
  });
  return { stages: stages.map((s) => ({ ...s, workstreams: s.workstreams.map((w) => ({ ...w, tasks: nest(`ws:${w.key}`) })) })) };
}

/** Index of a definition: nodes by key, the card above each node, its depth and whether it is a leaf. */
export function indexNodes(nodes) {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const parents = new Set(nodes.map((n) => n.parentKey).filter(Boolean));
  const root = new Map();
  for (const n of nodes) {
    let top = n, depth = 1;
    while (top.parentKey && byKey.has(top.parentKey) && depth <= nodes.length) { top = byKey.get(top.parentKey); depth += 1; }
    root.set(n.key, { card: top.key, depth });
  }
  return { byKey, cardOf: (k) => root.get(k)?.card, depthOf: (k) => root.get(k)?.depth, isLeaf: (k) => !parents.has(k) };
}

/** Finds one cycle in a graph given as Map(key -> prerequisite keys), without recursion so deep graphs are safe. */
export function findCycle(graph) {
  const state = new Map();
  for (const start of graph.keys()) {
    if (state.get(start)) continue;
    const path = [], stack = [[start, 0]];
    while (stack.length) {
      const top = stack.at(-1);
      const [node, i] = top;
      if (i === 0) { state.set(node, 1); path.push(node); }
      const next = (graph.get(node) ?? [])[i];
      if (next === undefined) { state.set(node, 2); path.pop(); stack.pop(); continue; }
      top[1] += 1;
      if (state.get(next) === 1) return [...path.slice(path.indexOf(next)), next];
      if (!state.get(next) && graph.has(next)) stack.push([next, 0]);
    }
  }
  return null;
}

/** Splits each node's prerequisites into those between cards and those inside one card. */
export function splitDependencies(nodes, index = indexNodes(nodes)) {
  const cards = new Map(nodes.filter((n) => !n.parentKey).map((n) => [n.key, new Set()]));
  const inner = new Map();
  for (const n of nodes) {
    for (const d of n.dependsOn ?? []) {
      if (!index.byKey.has(d)) continue;
      const [mine, theirs] = [index.cardOf(n.key), index.cardOf(d)];
      if (mine !== theirs) cards.get(mine)?.add(theirs);
      else inner.set(n.key, [...(inner.get(n.key) ?? []), d]);
    }
  }
  return { cards: new Map([...cards].map(([k, v]) => [k, [...v]])), inner };
}

/** Checks a definition. Errors block publishing; warnings do not. `roles` is Map(key -> { canExecute, canCheck }). */
export function checkDefinition({ stages, nodes }, roles, expected = {}) {
  const problems = [];
  const add = (level, code, at, message) => problems.push({ level, code, at, message });
  const error = (...args) => add('error', ...args);
  const index = indexNodes(nodes);
  const stageOrder = new Map(stages.map((s, i) => [s.key, i]));
  const streams = new Map(stages.flatMap((s) => s.workstreams.map((w) => [w.key, s.key])));

  const repeated = (keys, what) => { const seen = new Set(); for (const k of keys) { if (seen.has(k)) error('duplicate', k, `The ${what} key “${k}” is used more than once.`); seen.add(k); } };
  repeated(stages.map((s) => s.key), 'stage');
  repeated(stages.flatMap((s) => s.workstreams.map((w) => w.key)), 'workstream');
  repeated(nodes.map((n) => n.key), 'task');
  if (!stages.length) error('empty', '', 'Add at least one stage.');
  if (!nodes.length) error('empty', '', 'Add at least one task.');
  for (const s of stages) if (s.dayEnd < s.dayStart) error('dates', s.key, `Stage “${s.title}” ends before it starts.`);

  for (const n of nodes) {
    if (!n.title?.trim()) error('missing_field', n.key, 'This task has no title.');
    if (streams.get(n.workstreamKey) !== n.stageKey) error('hierarchy', n.key, `“${n.title}” is not in a known stage and workstream.`);
    if (n.parentKey && !index.byKey.has(n.parentKey)) error('hierarchy', n.key, `The parent of “${n.title}” does not exist.`);
    if (index.depthOf(n.key) > MAX_DEPTH) error('hierarchy', n.key, `“${n.title}” is nested more than ${MAX_DEPTH} levels deep, or inside itself.`);
    if (n.startDay != null && n.dueDay != null && n.dueDay < n.startDay) error('dates', n.key, `“${n.title}” is due before it starts.`);
    for (const d of n.dependsOn ?? []) {
      if (!index.byKey.has(d)) { error('missing_dependency', n.key, `“${n.title}” waits on “${d}”, which does not exist.`); continue; }
      if (stageOrder.get(index.byKey.get(d).stageKey) > stageOrder.get(n.stageKey)) error('deadlock', n.key, `“${n.title}” waits on a task in a later stage, so it could never start.`);
      for (const [a, b] of [[n.key, d], [d, n.key]]) {
        let up = index.byKey.get(a)?.parentKey;
        for (let i = 0; up && i < MAX_DEPTH + 1; i += 1) { if (up === b) { error('cycle', n.key, `“${n.title}” waits on its own parent or subtask.`); break; } up = index.byKey.get(up)?.parentKey; }
      }
    }
    if (n.parentKey) continue;
    for (const [field, label, ability] of [['executionRole', 'execution', 'canExecute'], ['checkerRole', 'checker', 'canCheck']]) {
      if (!n[field]) error('missing_field', n.key, `“${n.title}” has no ${label} role.`);
      else if (!roles.has(n[field])) error('invalid_role', n.key, `“${n.title}” uses an unknown ${label} role “${n[field]}”.`);
      else if (!roles.get(n[field])[ability]) error('invalid_role', n.key, `${n[field]} cannot be the ${label} role of “${n.title}”.`);
    }
    if (n.executionRole && n.executionRole === n.checkerRole) add('warning', 'same_role', n.key, `“${n.title}” is done and checked by the same role. It needs two different people.`);
    if (!n.estimatedMinutes) add('warning', 'no_estimate', n.key, `“${n.title}” has no effort estimate, so workload will not include it.`);
  }
  const { cards, inner } = splitDependencies(nodes, index);
  for (const graph of [cards, inner]) {
    const cycle = findCycle(graph);
    if (cycle) error('cycle', cycle[0], `These tasks wait on each other: ${cycle.map((k) => index.byKey.get(k)?.title ?? k).join(' → ')}.`);
  }
  const summary = summarise({ stages, nodes }, index);
  for (const [name, label] of [['stages', 'stages'], ['workstreams', 'workstreams'], ['activities', 'activities']]) {
    if (expected[name] != null && expected[name] !== summary[name]) error('count', '', `Expected ${expected[name]} ${label}, but found ${summary[name]}.`);
  }
  return { problems, summary, isValid: !problems.some((p) => p.level === 'error') };
}

export function summarise({ stages, nodes }, index = indexNodes(nodes)) {
  const leaves = nodes.filter((n) => index.isLeaf(n.key));
  return {
    stages: stages.length, workstreams: stages.reduce((a, s) => a + s.workstreams.length, 0), cards: nodes.filter((n) => !n.parentKey).length, activities: leaves.length,
    perStage: stages.map((s) => ({ key: s.key, title: s.title, workstreams: s.workstreams.length, activities: leaves.filter((n) => n.stageKey === s.key).length })),
  };
}
