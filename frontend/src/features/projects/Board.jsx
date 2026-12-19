import { Check, ChevronDown, ChevronRight, ListChecks, Lock, MessageSquare, Paperclip, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput } from '@/components/ui/Controls';
import { Avatar, ProgressBar, StatusBadge } from '@/components/ui/Display';
import { TaskPanel } from '@/features/work/TaskPanel';
import { useBasics, useGet, useListParams, useSend } from '@/hooks/useData';
import { cn } from '@/utils/cn';
import { plural, shortDate } from '@/utils/format';
import { optionsOf, PRIORITIES, statusOf, TASK_STATUSES } from '@/utils/status';

const GROUPS = { employee: ['Employee', (c) => c.assignee?.name ?? 'No one'], workstream: ['Workstream', (c) => c.workstream ?? 'None'], status: ['Status', (c) => statusOf(c.status).label], checker: ['Checker', (c) => c.checker?.name ?? 'No one'], priority: ['Priority', (c) => statusOf(c.priority).label] };
const COUNTS = [['ready', 'Ready'], ['assigned', 'Assigned'], ['in_progress', 'In progress'], ['submitted', 'In review'], ['checker_approved', 'To mark done'], ['waiting', 'Waiting'], ['completed', 'Completed'], ['skipped', 'Skipped'], ['deferred', 'Later']];

/** Finished and open stages. Later stages are named but closed until the work before them is cleared. */
function Stepper({ stages, value, onChange }) {
  const shown = stages.filter((s) => s.state !== 'locked');
  const locked = stages.length - shown.length;
  return (
    <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Stages">
      {shown.map((s) => (
        <button key={s.order} type="button" aria-pressed={s.order === value} onClick={() => onChange(s.order)} className={cn('min-w-52 shrink-0 rounded-[14px] border bg-card p-3 text-left', s.order === value ? 'border-primary ring-1 ring-primary' : 'hover:border-primary/50')}>
          <span className="flex items-center gap-2 text-xs text-subtle">{s.state === 'cleared' ? <Check className="size-4 text-success" aria-hidden /> : <span className="grid size-5 place-items-center rounded-full bg-primary-soft font-semibold text-primary-text">{s.order}</span>}{statusOf(s.state).label}</span>
          <span className="mt-1 line-clamp-2 block text-[13px] font-medium">{s.title}</span><ProgressBar value={s.clearance} label={`${s.title} cleared`} className="mt-2" />
        </button>
      ))}
      {locked > 0 && <span className="flex min-w-44 shrink-0 items-center gap-2 rounded-[14px] border border-dashed p-3 text-[13px] text-subtle"><Lock className="size-4" aria-hidden />{plural(locked, 'later stage')} opens as work is cleared</span>}
    </div>
  );
}

function Row({ card, open, onToggle, zone, showPerson }) {
  return (
    <li className="border-b last:border-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-hover/60">
        <ChevronRight className={cn('size-4 shrink-0 text-subtle transition-transform', open && 'rotate-90')} aria-hidden />
        <span className="min-w-0 flex-1"><span className="block font-medium">{card.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-subtle">{showPerson && <span>{card.assignee?.name ?? 'No one'}</span>}<span>{card.workstream}</span>{card.subtasks && <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" aria-hidden />{card.subtasks.ticked}/{card.subtasks.total}<span className="sr-only">subtasks</span></span>}{card.comments > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-hidden />{card.comments}<span className="sr-only">comments</span></span>}{card.files > 0 && <span className="inline-flex items-center gap-1"><Paperclip className="size-3.5" aria-hidden />{card.files}<span className="sr-only">files</span></span>}</span></span>
        <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">{card.isOverdue ? <span className="inline-flex items-center gap-1 text-[13px] font-medium text-danger-text"><TriangleAlert className="size-3.5" aria-hidden />{shortDate(card.dueDate, zone)}</span> : <span className="text-[13px] text-subtle">{shortDate(card.dueDate, zone)}</span>}<StatusBadge status={card.status} /></span>
      </button>
      {open && <div className="border-t bg-canvas/60 p-4 sm:p-5"><TaskPanel inline id={card.id} /></div>}
    </li>
  );
}

export function Board({ project }) {
  const [params, set] = useListParams({ group: 'employee' });
  const query = useGet(`/projects/${project.id}/board`, { stage: params.stage });
  const zone = useBasics()?.timeZone;
  const { act, busyPath } = useSend();
  const [open, setOpen] = useState(null);
  const [closed, setClosed] = useState({});
  const assign = async (employee) => {
    const result = await act(`/projects/${project.id}/assign-ready`, employee ? { employee } : {}, { success: (r) => `${plural(r.assigned, 'task')} assigned${r.skipped.length ? `, ${r.skipped.length} could not be: ${r.skipped[0].reason}` : ''}` });
    return result;
  };
  const cards = useMemo(() => (query.data?.cards ?? []).filter((c) => (!params.status || c.status === params.status) && (!params.priority || c.priority === params.priority) && (!params.checker || c.checker?.id === params.checker) && (!params.late || c.isOverdue) && (!params.search || `${c.title} ${c.code} ${c.workstream}`.toLowerCase().includes(params.search.toLowerCase()))), [query.data, params]);
  const groups = [...Map.groupBy(cards, GROUPS[params.group]?.[1] ?? GROUPS.employee[1])].sort(([a], [b]) => a.localeCompare(b));
  return (
    <QueryView query={query}>
      {(data) => {
        const stage = data.stages.find((s) => s.order === data.stage);
        const ready = data.cards.filter((c) => c.status === 'ready').length;
        const checkers = [...new Map(data.cards.filter((c) => c.checker).map((c) => [c.checker.id, { value: c.checker.id, label: c.checker.name }])).values()];
        return (
          <>
            <Stepper stages={data.stages} value={data.stage} onChange={(order) => { setOpen(null); set({ stage: order }); }} />
            <section className="mb-4 rounded-card border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-display text-lg font-semibold">{stage?.title}</h2><p className="text-[13px] text-subtle">{stage?.completed} of {stage?.total} activities completed{stage?.skipped > 0 && `, ${stage.skipped} skipped`}. Planned {shortDate(stage?.plannedStart, zone)} – {shortDate(stage?.plannedEnd, zone)}</p></div>
                <div className="flex flex-wrap gap-2">
                  {project.can.assign && ready > 0 && <Button busy={busyPath === `/projects/${project.id}/assign-ready`} onClick={() => assign()}>Assign {plural(ready, 'ready task')}</Button>}
                  {stage?.state === 'sign_off' && project.can.assign && <Button onClick={() => act(`/projects/${project.id}/stages/${stage.order}/sign-off`, {}, { success: 'Stage signed off' })}>Sign off this stage</Button>}
                </div>
              </div>
              <div role="group" aria-label="Tasks by status" className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-10">{COUNTS.map(([key, label]) => <button key={key} type="button" aria-pressed={params.status === key} onClick={() => set({ status: params.status === key ? '' : key })} className={cn('flex flex-col-reverse rounded-xl border px-3 py-2 text-left hover:border-primary/50', params.status === key && 'border-primary bg-primary-soft')}><span className="text-xs text-subtle">{label}</span><span className="text-lg font-semibold tabular-nums">{data.cards.filter((c) => c.status === key).length}</span></button>)}
                <button type="button" aria-pressed={Boolean(params.late)} onClick={() => set({ late: params.late ? '' : '1' })} className={cn('flex flex-col-reverse rounded-xl border px-3 py-2 text-left hover:border-primary/50', params.late && 'border-primary bg-primary-soft')}><span className="text-xs text-subtle">Overdue</span><span className="text-lg font-semibold tabular-nums">{data.cards.filter((c) => c.isOverdue).length}</span></button></div>
            </section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <FilterSelect label="Group by" all={null} value={params.group} onChange={(group) => set({ group })} options={Object.entries(GROUPS).map(([value, [label]]) => ({ value, label: `By ${label.toLowerCase()}` }))} />
              <SearchInput value={params.search} onChange={(search) => set({ search })} label="Search this stage" />
              <FilterSelect label="Statuses" value={params.status} onChange={(status) => set({ status })} options={optionsOf(...TASK_STATUSES)} />
              <FilterSelect label="Priorities" value={params.priority} onChange={(priority) => set({ priority })} options={PRIORITIES} />
              <FilterSelect label="Checkers" value={params.checker} onChange={(checker) => set({ checker })} options={checkers} />
            </div>
            {!groups.length && <div className="rounded-card border bg-card"><EmptyState title="No tasks match">Change the filters, or choose another stage.</EmptyState></div>}
            <div className="space-y-3">
              {groups.map(([name, list]) => {
                const mine = params.group === 'employee' && list[0].assignee ? list.filter((c) => c.status === 'ready').length : 0;
                return (
                  <section key={name} aria-label={name} className="overflow-hidden rounded-card border bg-card">
                    <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
                      <button type="button" aria-expanded={!closed[name]} onClick={() => setClosed({ ...closed, [name]: !closed[name] })} className="flex min-h-9 min-w-0 flex-1 items-center gap-3 text-left">{['employee', 'checker'].includes(params.group) && <Avatar name={name} className="size-8" />}<span className="font-semibold">{name}</span><span className="text-[13px] text-subtle">{plural(list.length, 'task')}</span><ChevronDown className={cn('size-4 text-subtle transition-transform', closed[name] && '-rotate-90')} aria-hidden /></button>
                      {project.can.assign && mine > 0 && <Button size="sm" variant="outline" onClick={() => assign(list[0].assignee.id)}>Assign {mine} ready</Button>}
                    </div>
                    {!closed[name] && <ul>{list.map((c) => <Row key={c.id} card={c} zone={zone} showPerson={params.group !== 'employee'} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />)}</ul>}
                  </section>
                );
              })}
            </div>
          </>
        );
      }}
    </QueryView>
  );
}
