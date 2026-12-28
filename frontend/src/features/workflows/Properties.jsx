import { Copy, Library, Plus, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { EmptyState } from '@/components/feedback/States';
import { Button } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/Controls';
import { Checkbox, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useGet, useOptions } from '@/hooks/useData';
import { cn } from '@/utils/cn';
import { plural } from '@/utils/format';
import { optionsOf, PRIORITIES } from '@/utils/status';
import { addFromLibrary, addNode, branch, cardOf, duplicateNode, newKey, patchNode, patchStage, patchStream, removeNode, removeStage, removeStream } from './definition';

/** A field that writes straight into the draft. Empty optional values are removed. */
function Input({ label, value, onChange, type = 'text', options, rows, lines, hint, disabled, min = 0 }) {
  const id = useId();
  const shared = { id, disabled, className: cn(inputClass, (rows || lines) && 'h-auto py-2.5'), 'aria-describedby': hint && `${id}-hint` };
  const change = (e) => { const v = e.target.value; onChange(lines ? v.split('\n') : type === 'number' ? (v === '' ? undefined : Math.max(min, Math.round(Number(v)))) : v); };
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{label}</label>
      {options ? <select {...shared} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}><option value="">Choose</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : rows || lines ? <textarea {...shared} rows={rows ?? 3} value={lines ? (value ?? []).join('\n') : value ?? ''} onChange={change} /> : <input {...shared} type={type} min={type === 'number' ? min : undefined} value={value ?? ''} onChange={change} />}
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

function LibraryPicker({ open, onClose, onPick }) {
  const [search, setSearch] = useState('');
  const { data = [] } = useGet(open && '/task-library', { search, isArchived: false, pageSize: 30 });
  return <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Add from the task library"><SearchInput value={search} onChange={setSearch} label="Search the library" className="sm:max-w-none" />{data.length ? <ul className="mt-3 max-h-80 divide-y overflow-y-auto">{data.map((t) => <li key={t.id}><button type="button" onClick={() => onPick(t)} className="w-full rounded px-2 py-2.5 text-left hover:bg-hover"><span className="block font-medium">{t.title}</span><span className="text-[13px] text-subtle">{[t.category, t.executionRole && `${t.executionRole} does it`, t.subtasks?.length > 0 && plural(t.subtasks.length, 'subtask')].filter(Boolean).join(' · ')}</span></button></li>)}</ul> : <EmptyState title="Nothing in the library matches" />}</Modal>;
}

function Dependencies({ definition, node, change, locked }) {
  const [text, setText] = useState('');
  const own = branch(definition.nodes, node.key);
  const titles = new Map(definition.nodes.map((n) => [n.key, n]));
  const waits = node.dependsOn ?? [];
  const found = text.trim().length < 2 ? [] : definition.nodes.filter((n) => !own.has(n.key) && !waits.includes(n.key) && n.key !== cardOf(definition.nodes, node.key)?.key && n.title.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 8);
  const set = (dependsOn) => change((d) => patchNode(d, node.key, { dependsOn }));
  return (
    <section>
      <h3 className="mb-1.5 text-[13px] font-medium">Waits for</h3>
      {!waits.length && <p className="text-[13px] text-subtle">Nothing. It can start as soon as its stage opens.</p>}
      <ul className="space-y-1">{waits.map((k) => <li key={k} className="flex items-center gap-2 rounded-lg bg-hover px-2.5 py-1.5 text-[13px]"><span className="min-w-0 flex-1">{titles.get(k)?.title ?? `${k} (missing)`}</span>{!locked && <button type="button" aria-label={`Stop waiting for ${titles.get(k)?.title ?? k}`} onClick={() => set(waits.filter((x) => x !== k))} className="grid size-7 place-items-center rounded hover:bg-card"><X className="size-4" /></button>}</li>)}</ul>
      {!locked && <div className="mt-2"><input type="search" aria-label="Find a task to wait for" placeholder="Find a task to wait for" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} />{found.length > 0 && <ul className="mt-1 rounded-control border">{found.map((n) => <li key={n.key}><button type="button" onClick={() => { set([...waits, n.key]); setText(''); }} className="w-full px-3 py-2 text-left text-[13px] hover:bg-hover">{n.title}<span className="block text-xs text-subtle">{definition.stages.find((s) => s.key === n.stageKey)?.title}</span></button></li>)}</ul>}</div>}
    </section>
  );
}

export function Properties({ definition, selected, change, select, locked }) {
  const roles = useGet('/designations', { pageSize: 100, isActive: true }).data ?? [];
  const services = [...new Set(definition.stages.flatMap((s) => s.workstreams.map((w) => w.service)).filter(Boolean))];
  const library = useOptions('/task-library', (t) => t.title, { pageSize: 1 });
  const [picking, setPicking] = useState(null);
  const add = (make, type) => { let made; change((d) => { const [next, key] = make(d); made = key; return next; }); select({ type, key: made }); };
  const roleOptions = (ability) => roles.filter((r) => r[ability]).map((r) => ({ value: r.key, label: `${r.key} · ${r.name}` }));
  const picker = <LibraryPicker open={Boolean(picking)} onClose={() => setPicking(null)} onPick={(t) => { add((d) => addFromLibrary(d, picking, t), 'node'); setPicking(null); }} />;

  if (selected?.type === 'stage') {
    const s = definition.stages.find((x) => x.key === selected.key);
    if (!s) return null;
    const set = (values) => change((d) => patchStage(d, s.key, values));
    return (
      <div className="space-y-4">
        <h2 className="font-semibold">Stage</h2>
        <Input label="Title" value={s.title} onChange={(title) => set({ title })} disabled={locked} />
        <div className="grid grid-cols-2 gap-3"><Input label="First day" type="number" value={s.dayStart} onChange={(v) => set({ dayStart: v ?? 0 })} disabled={locked} /><Input label="Last day" type="number" value={s.dayEnd} onChange={(v) => set({ dayEnd: v ?? 0 })} disabled={locked} /></div>
        <p className="text-xs text-subtle">Day 0 is the project’s start date, day 1 the next working day.</p>
        <Input label="Project status during this stage" value={s.projectStatus} onChange={(projectStatus) => set({ projectStatus })} options={optionsOf('onboarding', 'active', 'under_review', 'go_live', 'ongoing')} disabled={locked} />
        {!locked && <div className="flex flex-wrap gap-2 border-t pt-4"><Button size="sm" onClick={() => add((d) => { const key = newKey('W'); return [patchStage(d, s.key, { workstreams: [...s.workstreams, { key, title: 'New workstream' }] }), key]; }, 'stream')}><Plus />Add workstream</Button><Button size="sm" variant="outline" onClick={() => { change((d) => removeStage(d, s.key)); select(null); }}><Trash2 />Delete stage</Button></div>}
      </div>
    );
  }
  if (selected?.type === 'stream') {
    const stage = definition.stages.find((s) => s.workstreams.some((w) => w.key === selected.key));
    const w = stage?.workstreams.find((x) => x.key === selected.key);
    if (!w) return null;
    const place = { stageKey: stage.key, workstreamKey: w.key };
    return (
      <div className="space-y-4">
        <h2 className="font-semibold">Workstream</h2>
        <Input label="Title" value={w.title} onChange={(title) => change((d) => patchStream(d, w.key, { title }))} disabled={locked} />
        <Input label="Service" value={w.service} onChange={(service) => change((d) => patchStream(d, w.key, { service: service || undefined }))} disabled={locked} hint={`Only projects with this service get its tasks. Empty means every project does.${services.length ? ` In use: ${services.join(', ')}.` : ''}`} />
        {!locked && <div className="flex flex-wrap gap-2 border-t pt-4"><Button size="sm" onClick={() => add((d) => addNode(d, { ...place, title: 'New task' }), 'node')}><Plus />Add task</Button>{library.length > 0 && <Button size="sm" variant="outline" onClick={() => setPicking(place)}><Library />From library</Button>}<Button size="sm" variant="outline" onClick={() => { change((d) => removeStream(d, w.key)); select(null); }}><Trash2 />Delete</Button></div>}
        {picker}
      </div>
    );
  }
  const n = selected && definition.nodes.find((x) => x.key === selected.key);
  if (!n) return <EmptyState title="Nothing selected">Choose a stage, workstream or task to see and change its details.</EmptyState>;
  const set = (values) => change((d) => patchNode(d, n.key, values));
  return (
    <div className="space-y-4">
      <h2 className="font-semibold">{n.parentKey ? 'Subtask' : 'Task'}</h2>
      <Input label="Title" value={n.title} onChange={(title) => set({ title })} disabled={locked} />
      <Input label="Description" rows={3} value={n.description} onChange={(description) => set({ description: description || undefined })} disabled={locked} />
      {!n.parentKey && <>
        <Input label="Who does it" value={n.executionRole} onChange={(executionRole) => set({ executionRole })} options={roleOptions('canExecute')} disabled={locked} />
        <Input label="Who checks it" value={n.checkerRole} onChange={(checkerRole) => set({ checkerRole })} options={roleOptions('canCheck')} disabled={locked} />
        <div className="grid grid-cols-2 gap-3"><Input label="First day" type="number" value={n.startDay} onChange={(startDay) => set({ startDay })} disabled={locked} /><Input label="Due day" type="number" value={n.dueDay} onChange={(dueDay) => set({ dueDay })} disabled={locked} /></div>
        <Input label="Priority" value={n.priority} onChange={(priority) => set({ priority: priority ?? 'medium' })} options={PRIORITIES} disabled={locked} />
      </>}
      <Input label="Estimated minutes" type="number" value={n.estimatedMinutes} onChange={(estimatedMinutes) => set({ estimatedMinutes })} disabled={locked} />
      {!n.parentKey && <>
        <Input label="Report needed" rows={2} value={n.requiredReport} onChange={(v) => set({ requiredReport: v || undefined })} disabled={locked} hint="What to write when handing the work in." />
        <Input label="Accepted when" lines value={n.acceptanceCriteria} onChange={(v) => set({ acceptanceCriteria: v.some((x) => x.trim()) ? v : undefined })} disabled={locked} hint="One per line." />
        <Checkbox label="A file is required as evidence" checked={Boolean(n.evidenceRequired)} disabled={locked} onChange={(e) => set({ evidenceRequired: e.target.checked || undefined })} />
      </>}
      <Checkbox label="Optional" checked={Boolean(n.optional)} disabled={locked} onChange={(e) => set({ optional: e.target.checked || undefined })} />
      <Dependencies key={n.key} definition={definition} node={n} change={change} locked={locked} />
      {!locked && <div className="flex flex-wrap gap-2 border-t pt-4"><Button size="sm" onClick={() => add((d) => addNode(d, { stageKey: n.stageKey, workstreamKey: n.workstreamKey, parentKey: n.key, title: 'New subtask' }), 'node')}><Plus />Add subtask</Button><Button size="sm" variant="outline" onClick={() => add((d) => duplicateNode(d, n.key), 'node')}><Copy />Duplicate</Button><Button size="sm" variant="outline" onClick={() => { change((d) => removeNode(d, n.key)); select(null); }}><Trash2 />Delete</Button></div>}
    </div>
  );
}
