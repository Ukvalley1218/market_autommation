import { ChevronDown, ChevronUp, Plus, Printer, UserRoundPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SectionCard } from '@/components/cards/Card';
import { FlowGraph, layout } from '@/components/charts/FlowGraph';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { FilterSelect } from '@/components/ui/Controls';
import { Avatar, Pill, ProgressBar, StatusBadge } from '@/components/ui/Display';
import { inputClass } from '@/components/ui/Field';
import { Menu, MenuItem } from '@/components/ui/Overlay';
import { useGet, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { cn } from '@/utils/cn';

function Seat({ seat, onAssign, onEdit, can }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Avatar name={seat.holder?.name ?? '?'} className={cn(!seat.holder && 'bg-hover text-subtle')} />
      <div className="min-w-0 flex-1"><p className="truncate font-medium">{seat.holder ? <Link to={`/employees/${seat.holder.id}`} className="hover:underline">{seat.holder.name}</Link> : 'Vacant'}</p><p className="truncate text-[13px] text-subtle">{seat.code} · {seat.title}{!seat.holder && ` · covered by ${seat.backupPosition?.holder?.name ?? 'no one'}`}</p></div>
      {seat.holder ? seat.holder.availability !== 'available' && <StatusBadge status={seat.holder.availability} /> : <StatusBadge status="vacant" />}
      {(can('pods.assign') || can('pods.edit')) && <Menu label={`Actions for ${seat.code}`} trigger={<Button variant="ghost" size="icon" aria-label={`Actions for ${seat.code}`}><ChevronDown /></Button>}>{can('pods.assign') && (seat.holder ? <MenuItem onSelect={() => onAssign(seat, null)}>Leave this position empty</MenuItem> : <MenuItem icon={UserRoundPlus} onSelect={() => onAssign(seat)}>Choose a person</MenuItem>)}{can('pods.edit') && <MenuItem onSelect={() => onEdit(seat)}>Edit position</MenuItem>}</Menu>}
    </li>
  );
}

export function PodsPage() {
  useTitle('Team pods');
  const can = useCan();
  const query = useGet('/pods/overview');
  const { run, act } = useSend();
  const [open, setOpen] = useState(null);
  const { options: people } = usePeople();
  const designations = useOptions(can('designations.view') ? '/designations' : null);
  const departments = useOptions(can('departments.view') ? '/departments' : null);
  const positions = useOptions('/positions', (p) => `${p.code} · ${p.title}${p.holder ? ` (${p.holder.name})` : ''}`);
  const close = () => setOpen(null);
  const pods = (query.data ?? []).filter((p) => !p.isShared);
  const seat = open?.seat;
  const assign = (s, holder) => (holder === null ? act(`/positions/${s.id}/holder`, { holder: null }, { success: `${s.code} is now vacant. Open work stays with its owner until you reassign it.` }) : setOpen({ kind: 'holder', seat: s }));
  const seatFields = [{ name: 'title', label: 'Title', required: true }, { name: 'code', label: 'Code', required: true, hint: 'Such as GD3.' }, { name: 'designation', label: 'Designation', type: 'select', options: designations, required: true }, { name: 'department', label: 'Department', type: 'select', options: departments, required: true }, { name: 'pod', label: 'Pod', type: 'select', options: pods.map((p) => ({ value: p.id, label: p.name })), placeholder: 'Shared by all pods', empty: null }, { name: 'reportsTo', label: 'Reports to', type: 'select', options: positions.filter((p) => p.value !== seat?.id), empty: null }, { name: 'backupPosition', label: 'Covered by when vacant', type: 'select', options: positions.filter((p) => p.value !== seat?.id), empty: null }, { name: 'canCheck', label: 'Can check other people’s work', type: 'checkbox' }];
  return (
    <>
      <PageHeader title="Team pods" description="Positions, who holds them, and who covers vacant ones" actions={<>{can('pods.edit') && <Button variant="outline" onClick={() => setOpen({ kind: 'seat', seat: null })}><Plus />Add position</Button>}{can('pods.create') && <Button onClick={() => setOpen({ kind: 'pod' })}><Plus />Add pod</Button>}</>} />
      <QueryView query={query}>
        {(list) => (
          <>
            <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">{list.map((p) => (
              <SectionCard key={p.id} title={p.name} description={p.description} action={!p.isShared && can('pods.edit') && <Button variant="ghost" size="sm" onClick={() => setOpen({ kind: 'pod', pod: p })}>Edit</Button>}>
                <dl className="mb-3 grid grid-cols-4 gap-2 text-center">{[['Filled', p.filled], ['Vacant', p.vacant], ['Projects', p.activeProjects], ['Overdue', p.overdueTasks]].map(([k, v]) => <div key={k} className="rounded-lg bg-hover py-1.5"><dd className="font-semibold tabular-nums">{v}</dd><dt className="text-xs text-subtle">{k}</dt></div>)}</dl>
                {p.utilization != null && <div className="mb-2 flex items-center gap-3 text-[13px]"><span className="text-subtle">Capacity used</span><ProgressBar value={p.utilization} label={`${p.name} utilization`} className="flex-1" /><span className="font-medium tabular-nums">{p.utilization}%</span></div>}
                <ul className="divide-y">{p.positions.map((s) => <Seat key={s.id} seat={s} can={can} onAssign={assign} onEdit={(x) => setOpen({ kind: 'seat', seat: x })} />)}</ul>
              </SectionCard>
            ))}</div>
            {pods.length > 1 && <SectionCard title="Compare pods" className="mt-4"><div className="overflow-x-auto"><table className="w-full min-w-120 text-[13.5px]"><thead><tr className="text-left text-subtle">{['Pod', 'People', 'Vacant', 'Open projects', 'Open tasks', 'Overdue', 'Capacity used'].map((h) => <th key={h} scope="col" className="py-2 font-medium">{h}</th>)}</tr></thead><tbody>{pods.map((p) => <tr key={p.id} className="border-t"><th scope="row" className="py-2.5 text-left font-medium">{p.name}</th>{[p.filled, p.vacant, p.activeProjects, p.pendingTasks, p.overdueTasks, p.utilization == null ? '–' : `${p.utilization}%`].map((v, i) => <td key={i} className="tabular-nums">{v}</td>)}</tr>)}</tbody></table></div></SectionCard>}
          </>
        )}
      </QueryView>
      <FormModal open={open?.kind === 'holder'} onClose={close} title={`Who holds ${seat?.code}?`} description="If they hold another position, it becomes vacant." fields={[{ name: 'holder', label: 'Person', type: 'select', options: people, required: true, wide: true }]} submitLabel="Save" success="Position filled" onSubmit={(v) => run(`/positions/${seat.id}/holder`, v)} />
      <FormModal open={open?.kind === 'seat'} onClose={close} wide title={seat ? `Edit ${seat.code}` : 'Add position'} fields={seatFields} values={seat ?? { canCheck: true }} submitLabel="Save position" success="Position saved" onSubmit={(v) => (seat ? run(`/positions/${seat.id}`, { ...v, version: seat.version }, 'PATCH') : run('/positions', v))} />
      <FormModal open={open?.kind === 'pod'} onClose={close} title={open?.pod ? 'Edit pod' : 'Add pod'} fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 2 }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} values={open?.pod ?? { isActive: true }} submitLabel="Save pod" success="Pod saved" onSubmit={(v) => (open.pod ? run(`/pods/${open.pod.id}`, { ...v, version: open.pod.version }, 'PATCH') : run('/pods', v))} />
    </>
  );
}

const xml = (t) => String(t).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Draws the chart as a vector page with plain text names, sized for a wall poster or a handout. */
function printChart(seats, size, title) {
  const nodes = layout(seats.map((s) => ({ id: s.id, seat: s })), seats.filter((s) => s.reportsTo).map((s) => ({ source: s.reportsTo, target: s.id })), { direction: 'TB', width: 170, height: 64, stack: 5 });
  const at = new Map(nodes.map((n) => [n.id, n]));
  const w = Math.max(...nodes.map((n) => n.position.x + n.width)) + 20, h = Math.max(...nodes.map((n) => n.position.y + n.height)) + 20;
  const lines = nodes.filter((n) => at.has(n.seat.reportsTo)).map((n) => { const p = at.get(n.seat.reportsTo), x1 = p.position.x + p.width / 2, y1 = p.position.y + p.height, x2 = n.position.x + n.width / 2, y2 = n.position.y; return `<path d="M${x1} ${y1}V${(y1 + y2) / 2}H${x2}V${y2}" fill="none" stroke="#94a3b8"/>`; });
  const boxes = nodes.map(({ seat: s, position: { x, y }, width, height }) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="${s.holder ? '#fff' : '#fef3c7'}" stroke="#0f766e"/><text x="${x + 10}" y="${y + 22}" font-size="12" font-weight="700">${xml((s.holder?.name ?? 'Vacant').slice(0, 24))}</text><text x="${x + 10}" y="${y + 38}" font-size="9.5" fill="#475569">${xml(s.title.slice(0, 32))}</text><text x="${x + 10}" y="${y + 53}" font-size="9.5" fill="#475569">${xml(`${s.code} · ${s.pod?.name ?? 'Shared'}`)}</text>`);
  const page = window.open('', '_blank');
  if (!page) return false;
  page.document.write(`<!doctype html><title>${xml(title)}</title><style>@page{size:${size} landscape;margin:10mm}body{margin:0;font-family:Arial,sans-serif}h1{font-size:18px;margin:0 0 8px}svg{width:100%;max-height:calc(100vh - 40px)}</style><h1>${xml(title)}</h1><svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 ${w} ${h}" font-family="Arial">${lines.join('')}${boxes.join('')}</svg>`);
  page.document.close();
  page.focus();
  setTimeout(() => page.print(), 300);
  return true;
}

export function OrganizationPage() {
  useTitle('Organization tree');
  const query = useGet('/organization-tree');
  const [pod, setPod] = useState('');
  const [text, setText] = useState('');
  const [closed, setClosed] = useState([]);
  const seats = useMemo(() => query.data ?? [], [query.data]);
  const pods = [...new Map(seats.filter((s) => s.pod).map((s) => [s.pod.id, { value: s.pod.id, label: s.pod.name }])).values()];
  const focus = text.length > 1 ? seats.find((s) => `${s.holder?.name ?? ''} ${s.code} ${s.title}`.toLowerCase().includes(text.toLowerCase()))?.id : null;
  const { nodes, edges } = useMemo(() => {
    const byId = new Map(seats.map((s) => [s.id, s]));
    const above = (s) => { const list = []; for (let at = byId.get(s.reportsTo); at && list.length < 20; at = byId.get(at.reportsTo)) list.push(at.id); return list; };
    const matches = seats.filter((s) => !pod || s.pod?.id === pod);
    // People above the chosen pod stay visible, so the chart keeps its lines.
    const keep = new Set([...matches.map((s) => s.id), ...matches.flatMap(above)]);
    const shown = seats.filter((s) => keep.has(s.id) && !above(s).some((id) => closed.includes(id)));
    const reports = (id) => seats.filter((s) => s.reportsTo === id && keep.has(s.id)).length;
    return {
      nodes: shown.map((s) => ({ id: s.id, width: 210, height: 92, data: { content: (
        <div className={cn('flex h-full flex-col rounded-xl border bg-card px-3 py-2', s.id === focus && 'ring-2 ring-primary', !s.holder && 'border-dashed')}>
          <div className="flex items-center gap-2"><Avatar name={s.holder?.name ?? '?'} className="size-7 text-[10px]" /><div className="min-w-0 flex-1">{s.holder ? <Link to={`/employees/${s.holder.id}`} className="block truncate text-[13px] font-semibold hover:underline">{s.holder.name}</Link> : <span className="text-[13px] font-semibold">Vacant</span>}<p className="truncate text-xs text-subtle">{s.title}</p></div></div>
          <div className="mt-auto flex items-center gap-1.5 text-xs text-subtle"><span>{s.code}</span><span>{s.pod?.name ?? 'Shared'}</span>{s.utilization != null && <span>{s.utilization}%</span>}{reports(s.id) > 0 && <button type="button" aria-expanded={!closed.includes(s.id)} aria-label={`${reports(s.id)} people under ${s.holder?.name ?? s.code}`} onClick={() => setClosed((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id]))} className="nodrag ml-auto flex items-center gap-0.5 rounded px-1 font-medium text-ink hover:bg-hover">{reports(s.id)}{closed.includes(s.id) ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}</button>}</div>
        </div>) } })),
      edges: shown.filter((s) => s.reportsTo && keep.has(s.reportsTo)).map((s) => ({ id: s.id, source: s.reportsTo, target: s.id, type: 'smoothstep' })),
    };
  }, [seats, pod, closed, focus]);
  return (
    <>
      <PageHeader title="Organization tree" description="Who reports to whom. Edit the lines in Team Pods." actions={<>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label="Find a person" placeholder="Find a person" className={cn(inputClass, 'h-10 w-48')} />
        <FilterSelect label="Pods" value={pod} onChange={setPod} options={pods} />
        <Button variant="outline" onClick={() => setClosed(closed.length ? [] : seats.filter((s) => s.reportsTo && seats.some((x) => x.reportsTo === s.id)).map((s) => s.id))}>{closed.length ? 'Expand all' : 'Collapse'}</Button>
        <Menu label="Print" trigger={<Button variant="outline"><Printer />Print or save PDF</Button>}>{[['A2', 'A2 poster'], ['A3', 'A3 poster'], ['A4', 'A4 landscape']].map(([size, label]) => <MenuItem key={size} onSelect={() => printChart(seats.filter((s) => nodes.some((n) => n.id === s.id)), size, 'Growth Valley organization')}>{label}</MenuItem>)}</Menu>
      </>} />
      <QueryView query={query}>{() => <FlowGraph label="Organization tree" direction="TB" stack={5} nodes={nodes} edges={edges} focus={focus} height="calc(100dvh - 220px)" />}</QueryView>
      <p className="mt-2 text-[13px] text-on-canvas">Reporting lines are a first proposal. Percentages show planned work against capacity for the next 5 working days. <Pill className="ml-1">{seats.filter((s) => !s.holder).length} vacant</Pill></p>
    </>
  );
}
