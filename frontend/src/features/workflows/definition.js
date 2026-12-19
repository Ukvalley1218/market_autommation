/* Changes to a workflow definition. Pure: each function returns a new definition. */
export const newKey = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const byOrder = (a, b) => a.order - b.order;
export const childrenOf = (nodes, parentKey, workstreamKey) => nodes.filter((n) => (n.parentKey ?? null) === (parentKey ?? null) && (parentKey || n.workstreamKey === workstreamKey)).sort(byOrder);
export const cardOf = (nodes, key) => { let at = nodes.find((n) => n.key === key); for (let i = 0; at?.parentKey && i < 10; i += 1) { const up = at.parentKey; at = nodes.find((n) => n.key === up); } return at; };
/** A node and everything under it. */
export function branch(nodes, key) {
  const keys = new Set([key]);
  for (let grew = true; grew;) { grew = false; for (const n of nodes) if (n.parentKey && keys.has(n.parentKey) && !keys.has(n.key)) { keys.add(n.key); grew = true; } }
  return keys;
}
export const patchNode = (d, key, values) => ({ ...d, nodes: d.nodes.map((n) => (n.key === key ? { ...n, ...values } : n)) });
export const patchStage = (d, key, values) => ({ ...d, stages: d.stages.map((s) => (s.key === key ? { ...s, ...values } : s)) });
export const patchStream = (d, key, values) => ({ ...d, stages: d.stages.map((s) => ({ ...s, workstreams: s.workstreams.map((w) => (w.key === key ? { ...w, ...values } : w)) })) });

/** Adds a task to a workstream, or a subtask when `parentKey` is given. */
export function addNode(d, { stageKey, workstreamKey, parentKey = null, ...values }) {
  const key = newKey('T');
  const order = Math.max(-1, ...childrenOf(d.nodes, parentKey, workstreamKey).map((n) => n.order)) + 1;
  return [{ ...d, nodes: [...d.nodes, { priority: 'medium', ...values, key, parentKey, stageKey, workstreamKey, order }] }, key];
}
/** Adds a library task with its subtasks. */
export function addFromLibrary(d, place, item) {
  const { title, description, executionRole, checkerRole, estimatedMinutes, priority, requiredReport, evidenceRequired, acceptanceCriteria, subtasks = [] } = item;
  let [next, key] = addNode(d, { ...place, title, description, executionRole, checkerRole, estimatedMinutes, priority, requiredReport, evidenceRequired, acceptanceCriteria });
  for (const s of subtasks) [next] = addNode(next, { ...place, parentKey: key, title: s });
  return [next, key];
}
/** Removes tasks and every link that pointed at them. */
function dropNodes(d, keys) {
  return { ...d, nodes: d.nodes.filter((n) => !keys.has(n.key)).map((n) => (n.dependsOn?.some((k) => keys.has(k)) ? { ...n, dependsOn: n.dependsOn.filter((k) => !keys.has(k)) } : n)) };
}
export const removeNode = (d, key) => dropNodes(d, branch(d.nodes, key));
export const removeStream = (d, key) => { const next = dropNodes(d, new Set(d.nodes.filter((n) => n.workstreamKey === key).map((n) => n.key))); return { ...next, stages: next.stages.map((s) => ({ ...s, workstreams: s.workstreams.filter((w) => w.key !== key) })) }; };
export const removeStage = (d, key) => { const next = dropNodes(d, new Set(d.nodes.filter((n) => n.stageKey === key).map((n) => n.key))); return { ...next, stages: next.stages.filter((s) => s.key !== key) }; };
export function duplicateNode(d, key) {
  const keys = branch(d.nodes, key);
  const names = new Map([...keys].map((k) => [k, newKey('T')]));
  const copies = d.nodes.filter((n) => keys.has(n.key)).map((n) => ({ ...n, key: names.get(n.key), parentKey: names.get(n.parentKey) ?? n.parentKey, title: n.key === key ? `${n.title} (copy)` : n.title, order: n.key === key ? n.order + 0.5 : n.order, dependsOn: n.dependsOn?.map((k) => names.get(k) ?? k) }));
  return [renumber({ ...d, nodes: [...d.nodes, ...copies] }, copies.find((n) => n.key === names.get(key))), names.get(key)];
}
/** Gives the siblings of a node whole numbers again. */
function renumber(d, node) {
  const order = new Map(childrenOf(d.nodes, node.parentKey, node.workstreamKey).map((n, i) => [n.key, i]));
  return { ...d, nodes: d.nodes.map((n) => (order.has(n.key) ? { ...n, order: order.get(n.key) } : n)) };
}
const moveTo = (list, from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

/**
 * Drops one tree row on another. Siblings change places. A task dropped on another workstream, or on a task in one, moves there with its subtasks.
 * `active` and `over` are { type: 'stage' | 'stream' | 'node', key }. Returns the same definition when the move makes no sense.
 */
export function move(d, active, over) {
  if (active.key === over.key) return d;
  if (active.type === 'stage') {
    if (over.type !== 'stage') return d;
    const at = (k) => d.stages.findIndex((s) => s.key === k);
    return { ...d, stages: moveTo(d.stages, at(active.key), at(over.key)) };
  }
  if (active.type === 'stream') {
    const from = d.stages.find((s) => s.workstreams.some((w) => w.key === active.key));
    const to = d.stages.find((s) => (over.type === 'stage' ? s.key === over.key : s.workstreams.some((w) => w.key === over.key)));
    if (!to) return d;
    const index = (s, k) => s.workstreams.findIndex((w) => w.key === k);
    if (from === to) return over.type === 'stage' ? d : { ...d, stages: d.stages.map((s) => (s === from ? { ...s, workstreams: moveTo(s.workstreams, index(s, active.key), index(s, over.key)) } : s)) };
    const item = from.workstreams.find((w) => w.key === active.key);
    return {
      stages: d.stages.map((s) => (s === from ? { ...s, workstreams: s.workstreams.filter((w) => w !== item) } : s === to ? { ...s, workstreams: over.type === 'stage' ? [...s.workstreams, item] : s.workstreams.toSpliced(index(s, over.key), 0, item) } : s)),
      nodes: d.nodes.map((n) => (n.workstreamKey === item.key ? { ...n, stageKey: to.key } : n)),
    };
  }
  const node = d.nodes.find((n) => n.key === active.key);
  if (over.type === 'node') {
    const target = d.nodes.find((n) => n.key === over.key);
    if ((target.parentKey ?? null) === (node.parentKey ?? null) && target.workstreamKey === node.workstreamKey) {
      const list = childrenOf(d.nodes, node.parentKey, node.workstreamKey).map((n) => n.key);
      const order = new Map(moveTo(list, list.indexOf(node.key), list.indexOf(target.key)).map((k, i) => [k, i]));
      return { ...d, nodes: d.nodes.map((n) => (order.has(n.key) ? { ...n, order: order.get(n.key) } : n)) };
    }
    if (node.parentKey || target.parentKey) return d;
  }
  if (node.parentKey || over.type === 'stage') return d;
  const workstreamKey = over.type === 'stream' ? over.key : d.nodes.find((n) => n.key === over.key).workstreamKey;
  if (workstreamKey === node.workstreamKey) return d;
  const stageKey = d.stages.find((s) => s.workstreams.some((w) => w.key === workstreamKey)).key;
  const keys = branch(d.nodes, node.key);
  const order = over.type === 'node' ? d.nodes.find((n) => n.key === over.key).order - 0.5 : Infinity;
  const moved = { ...d, nodes: d.nodes.map((n) => (keys.has(n.key) ? { ...n, workstreamKey, stageKey, ...(n === node && { order: Number.isFinite(order) ? order : d.nodes.length }) } : n)) };
  return renumber(moved, { ...node, workstreamKey });
}
