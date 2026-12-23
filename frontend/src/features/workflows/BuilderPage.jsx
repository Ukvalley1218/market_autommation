import { CircleCheck, Plus, Redo2, Save, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Card } from '@/components/cards/Card';
import { FlowGraph } from '@/components/charts/FlowGraph';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { FilterSelect, Tabs } from '@/components/ui/Controls';
import { StatusBadge } from '@/components/ui/Display';
import { ConfirmationDialog } from '@/components/ui/Overlay';
import { useGet, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { plural } from '@/utils/format';
import { branch, cardOf, move, newKey, patchNode } from './definition';
import { Problems } from './Problems';
import { Properties } from './Properties';
import { Tree } from './Tree';

const typeOf = (d, key) => (d.stages.some((s) => s.key === key) ? 'stage' : d.stages.some((s) => s.workstreams.some((w) => w.key === key)) ? 'stream' : 'node');

/** The tasks of one stage and the links between them. Drag from one task to another to add a link. */
function Canvas({ definition, stageKey, selected, select, change, locked }) {
  const { nodes, edges } = useMemo(() => {
    const cards = definition.nodes.filter((n) => !n.parentKey && n.stageKey === stageKey);
    const ids = new Set(cards.map((c) => c.key));
    const streams = new Map(definition.stages.flatMap((s) => s.workstreams.map((w) => [w.key, w.title])));
    return {
      nodes: cards.map((c) => ({ id: c.key, data: { content: <div className={cn('flex h-full cursor-pointer flex-col justify-center rounded-xl border bg-card px-3', selected?.key === c.key && 'border-primary ring-2 ring-primary')}><span className="line-clamp-2 text-[13px] leading-4.5 font-medium">{c.title}</span><span className="truncate text-xs text-subtle">{c.executionRole ?? '?'} → {c.checkerRole ?? '?'} · {streams.get(c.workstreamKey)}</span></div> } })),
      edges: cards.flatMap((c) => (c.dependsOn ?? []).filter((d) => ids.has(d)).map((d) => ({ id: `${d}>${c.key}`, source: d, target: c.key }))),
    };
  }, [definition, stageKey, selected]);
  const connect = ({ source, target }) => change((d) => {
    const node = d.nodes.find((n) => n.key === target);
    return source === target || node.dependsOn?.includes(source) ? d : patchNode(d, target, { dependsOn: [...(node.dependsOn ?? []), source] });
  });
  if (!nodes.length) return <Card className="h-full"><EmptyState title="No tasks in this stage">Add a workstream, then a task.</EmptyState></Card>;
  return <FlowGraph label="Tasks of this stage" nodes={nodes} edges={edges} height="calc(100dvh - 300px)" connectable={!locked} onConnect={connect} onNodeClick={(_e, n) => select({ type: 'node', key: n.id })} />;
}

function Editor({ version }) {
  const can = useCan();
  const [, setSearch] = useSearchParams();
  const { run, act, busy } = useSend();
  const locked = version.status === 'published' || !can('workflows.edit');
  const [history, setHistory] = useState({ past: [], now: { stages: version.stages, nodes: version.nodes }, future: [] });
  const [saved, setSaved] = useState({ definition: history.now, version: version.version });
  const [selected, setSelected] = useState(null);
  const [open, setOpen] = useState(() => new Set(version.stages.slice(0, 1).map((s) => s.key)));
  const [report, setReport] = useState(null);
  const [panel, setPanel] = useState('tree');
  const [asking, setAsking] = useState(false);
  const definition = history.now;
  const isDirty = definition !== saved.definition;
  const change = useCallback((make) => setHistory((h) => { const now = make(h.now); return now === h.now ? h : { past: [...h.past, h.now].slice(-50), now, future: [] }; }), []);
  const undo = () => setHistory((h) => ({ past: h.past.slice(0, -1), now: h.past.at(-1), future: [h.now, ...h.future] }));
  const redo = () => setHistory((h) => ({ past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) }));
  useEffect(() => {
    if (!isDirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const select = (item) => {
    setSelected(item && { type: item.type, key: item.key });
    if (item) setPanel('details');
  };
  /** Opens every branch above an item, then selects it. */
  const reveal = (key) => {
    const type = typeOf(definition, key);
    const node = definition.nodes.find((n) => n.key === key);
    const above = node ? [node.stageKey, node.workstreamKey, ...definition.nodes.filter((n) => branch(definition.nodes, n.key).has(key)).map((n) => n.key)] : definition.stages.filter((s) => s.workstreams.some((w) => w.key === key)).map((s) => s.key);
    setOpen((o) => new Set([...o, ...above]));
    select({ type, key });
  };
  const save = async () => {
    const sending = definition;
    const clean = { stages: sending.stages, nodes: sending.nodes.map((n) => ({ ...n, ...(n.acceptanceCriteria && { acceptanceCriteria: n.acceptanceCriteria.map((c) => c.trim()).filter(Boolean) }) })) };
    const r = await act(`/workflow-versions/${version.id}`, { ...clean, version: saved.version }, { method: 'PUT', success: 'Draft saved' });
    if (r) { setSaved({ definition: sending, version: r.version }); setReport(r); }
    return r;
  };
  const check = async () => {
    if (isDirty && !locked) { if (await save()) setPanel('check'); return; }
    await checkSaved();
  };
  const checkSaved = async () => {
    const r = await act(`/workflow-versions/${version.id}/check`, undefined, { method: 'GET' });
    if (r) { setReport(r); setPanel('check'); }
  };
  const publish = async () => {
    setAsking(false);
    if (isDirty) {
      const r = await save();
      if (!r) return;
      if (!r.isValid) { setPanel('check'); toast.error(`Not published. ${r.problems.find((p) => p.level === 'error').message}`); return; }
    }
    try { await run(`/workflow-versions/${version.id}/publish`); toast.success('Published. New projects use this version.'); } catch (err) { toast.error(err.details?.[0] ? `Not published. ${err.details[0].message}` : err.message); if (err.status === 409) await checkSaved(); }
  };
  const addStage = () => { const key = newKey('S'); change((d) => { const last = d.stages.at(-1)?.dayEnd ?? -1; return { ...d, stages: [...d.stages, { key, title: 'New stage', dayStart: last + 1, dayEnd: last + 1, workstreams: [] }] }; }); select({ type: 'stage', key }); };
  const stageKey = (selected && (selected.type === 'stage' ? selected.key : selected.type === 'stream' ? definition.stages.find((s) => s.workstreams.some((w) => w.key === selected.key))?.key : cardOf(definition.nodes, selected.key)?.stageKey)) ?? definition.stages[0]?.key;
  const toggle = (key) => setOpen((o) => { const next = new Set(o); if (!next.delete(key)) next.add(key); return next; });
  const box = 'rounded-card border bg-card p-3 lg:block lg:max-h-[calc(100dvh-250px)] lg:overflow-y-auto';
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge status={version.status} />
        <span className="text-[13px] text-on-canvas">{plural(definition.stages.length, 'stage')}, {plural(definition.nodes.filter((n) => !n.parentKey).length, 'task')}{isDirty && ', not saved'}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {!locked && <><Button variant="ghost" size="icon" aria-label="Undo" disabled={!history.past.length} onClick={undo}><Undo2 /></Button><Button variant="ghost" size="icon" aria-label="Redo" disabled={!history.future.length} onClick={redo}><Redo2 /></Button></>}
          <Button variant="outline" onClick={check}><CircleCheck />Check</Button>
          {!locked && <Button variant="outline" disabled={!isDirty} busy={busy} onClick={save}><Save />Save draft</Button>}
          {version.status === 'draft' && can('workflows.approve') && <Button onClick={() => setAsking(true)}>Publish</Button>}
          {version.status === 'published' && can('workflows.edit') && <Button onClick={async () => { const r = await act(`/workflow-templates/${version.template.id}/draft`); if (r) setSearch({ version: r.versionId }); }}>Start a new draft</Button>}
        </div>
      </div>
      {version.status === 'published' && <p className="mb-3 rounded-control border bg-card px-3 py-2 text-[13px]">Published versions cannot change. Running projects keep the version they started with.</p>}
      <Tabs label="Builder panels" className="mb-3 lg:hidden" value={panel} onChange={setPanel} tabs={[{ key: 'tree', label: 'Structure' }, { key: 'canvas', label: 'Links' }, { key: 'details', label: 'Details' }, ...(report ? [{ key: 'check', label: 'Check' }] : [])]} />
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[300px_1fr_320px]">
        <section aria-label="Structure" className={cn(box, panel !== 'tree' && 'hidden')}>
          {!locked && <Button size="sm" variant="outline" className="mb-2 w-full" onClick={addStage}><Plus />Add stage</Button>}
          {definition.stages.length ? <Tree definition={definition} open={open} selected={selected} onToggle={toggle} onSelect={select} onMove={(a, b) => change((d) => move(d, a, b))} locked={locked} /> : <EmptyState title="This workflow is empty">Add its first stage.</EmptyState>}
        </section>
        <section aria-label="Links" className={cn('min-w-0 lg:block', panel !== 'canvas' && 'hidden')}>
          <Canvas definition={definition} stageKey={stageKey} selected={selected} select={select} change={change} locked={locked} />
          {!locked && <p className="mt-2 text-[13px] text-on-canvas">Drag from the edge of one task to another to make the second wait for the first.</p>}
        </section>
        <aside aria-label="Details" className={cn(box, !['details', 'check'].includes(panel) && 'hidden')}>
          {report && <Tabs label="Details or check" className="mb-3 hidden lg:flex" value={panel === 'check' ? 'check' : 'details'} onChange={setPanel} tabs={[{ key: 'details', label: 'Details' }, { key: 'check', label: 'Check', count: report.problems.length }]} />}
          {panel === 'check' && report ? <>{isDirty && <p className="mb-2 text-[13px] text-subtle">You changed the draft after this check.</p>}<Problems problems={report.problems} onOpen={reveal} /></> : <Properties definition={definition} selected={selected} change={change} select={(x) => { select(x); if (x?.key) setOpen((o) => new Set([...o, stageKey, ...(selected ? [selected.key] : [])])); }} locked={locked} />}
        </aside>
      </div>
      <ConfirmationDialog open={asking} onOpenChange={setAsking} title={`Publish version ${version.number}?`} description="New projects will use it. After publishing, changes need a new draft. Running projects are not affected." confirmLabel="Publish" busy={busy} onConfirm={publish} />
    </>
  );
}

export default function BuilderPage() {
  useTitle('Workflow builder');
  const [search, setSearch] = useSearchParams();
  const list = useGet('/workflow-templates');
  const versions = (list.data ?? []).flatMap((t) => t.versions.map((v) => ({ value: v.id, label: `${t.name}, version ${v.number}${v.status === 'draft' ? ' (draft)' : ''}`, status: v.status })));
  const id = search.get('version') ?? (versions.find((v) => v.status === 'draft') ?? versions[0])?.value;
  // Read once per visit: a background refresh must not replace what is being edited.
  const query = useGet(id && `/workflow-versions/${id}`, {}, { staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, placeholderData: undefined });
  return (
    <>
      <PageHeader back={{ to: '/workflows', label: 'Workflow templates' }} title="Workflow builder" description={query.data?.template?.name} actions={versions.length > 0 && <FilterSelect label="Workflow version" all={null} value={id} onChange={(version) => setSearch({ version })} options={versions} className="max-w-80" />} />
      <QueryView query={list}>{(templates) => (templates.length || id ? <QueryView query={query}>{(v) => <Editor key={`${v.id}:${v.status}`} version={v} />}</QueryView> : <Card><EmptyState title="No workflows yet">Create one on the Workflow templates page.</EmptyState></Card>)}</QueryView>
    </>
  );
}
