import { CircleAlert, CircleCheck, Flag, Lock } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FilterSelect, Tabs } from '@/components/ui/Controls';
import { Avatar, ProgressBar, Skeleton, StatusBadge } from '@/components/ui/Display';
import { useBasics, useGet } from '@/hooks/useData';
import { cn } from '@/utils/cn';
import { day, plural, shortDate } from '@/utils/format';
import { statusOf } from '@/utils/status';

const FlowGraph = lazy(() => import('@/components/charts/FlowGraph').then((m) => ({ default: m.FlowGraph })));
const VIEWS = [['gantt', 'Gantt'], ['days', 'Day by day'], ['stages', 'Stages and milestones'], ['flow', 'Dependencies'], ['team', 'Pod flow'], ['rules', 'Rules and gaps']].map(([key, label]) => ({ key, label }));
const DAY = 86_400_000;

function Gantt({ data, zone }) {
  const [stage, setStage] = useState('');
  const cards = data.cards.filter((c) => !stage || String(c.stage.order) === stage);
  if (!cards.length) return <EmptyState title="No tasks here" />;
  const start = (c) => +new Date(c.startedAt ?? c.plannedStartDate), end = (c) => +new Date(c.completedAt ?? c.dueDate);
  const from = Math.min(...cards.map((c) => Math.min(+new Date(c.plannedStartDate), start(c)))) - DAY / 2;
  const to = Math.max(...cards.map((c) => Math.max(+new Date(c.dueDate), end(c)))) + DAY / 2;
  const x = (t) => ((t - from) / (to - from)) * 100;
  const ticks = Array.from({ length: Math.ceil((to - from) / DAY) }, (_, i) => from + i * DAY + DAY / 2).filter((_, i, all) => i % Math.ceil(all.length / 14) === 0);
  const bar = (a, b) => ({ left: `${x(a)}%`, width: `${Math.max(0.6, x(b) - x(a))}%` });
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4"><FilterSelect label="Stages" value={stage} onChange={setStage} options={data.stages.map((s) => ({ value: String(s.order), label: s.title }))} /><span className="flex items-center gap-1.5 text-[13px] text-subtle"><span className="h-3 w-6 rounded border border-control bg-hover" />Planned</span><span className="flex items-center gap-1.5 text-[13px] text-subtle"><span className="h-3 w-6 rounded" style={{ background: 'var(--chart-done)' }} />Actual</span><span className="flex items-center gap-1.5 text-[13px] text-subtle"><span className="h-4 w-0.5 bg-ink" />Today</span></div>
      <div className="max-h-[70dvh] overflow-auto rounded-[14px] border"><div className="min-w-200">
        <div className="sticky top-0 z-10 flex border-b bg-card text-xs text-subtle"><span className="w-64 shrink-0 border-r px-3 py-2">Task</span><div className="relative h-8 flex-1">{ticks.map((t) => <span key={t} className="absolute top-2 -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(t)}%` }}>{shortDate(t, zone)}</span>)}</div></div>
        {cards.map((c) => (
          <div key={c.id} className="flex border-b last:border-0"><Link to={`/tasks/${c.id}`} className="w-64 shrink-0 truncate border-r px-3 py-2 text-[13px] hover:underline" title={c.title}>{c.title}</Link>
            <div className="relative flex-1" title={`${c.title}: planned ${shortDate(c.plannedStartDate, zone)} – ${shortDate(c.dueDate, zone)}, ${statusOf(c.status).label}`}>
              <span className="absolute top-2 h-5 rounded border border-control bg-hover" style={bar(+new Date(c.plannedStartDate), +new Date(c.dueDate))} />
              {(c.startedAt || c.completedAt) && <span className="absolute top-3 h-3 rounded" style={{ ...bar(Math.min(start(c), end(c)), c.completedAt ? end(c) : Date.now()), background: 'var(--chart-done)' }} />}
              {Date.now() > from && Date.now() < to && <span className="absolute inset-y-0 w-0.5 bg-ink/70" style={{ left: `${x(Date.now())}%` }} />}
            </div></div>
        ))}
      </div></div>
    </div>
  );
}

function Days({ data, zone }) {
  const key = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(d));
  const groups = [...Map.groupBy(data.cards, (c) => key(c.dueDate))].sort();
  const today = key(Date.now());
  return <ol className="space-y-5 border-l pl-5">{groups.map(([date, list]) => <li key={date} className="relative"><span className={cn('absolute top-1 -left-[26px] size-3 rounded-full border-2 border-card', date === today ? 'bg-primary' : 'bg-faint')} aria-hidden /><h3 className="font-semibold">{day(date, { weekday: 'long', day: 'numeric', month: 'long' })}{date === today && ' (today)'}<span className="ml-2 text-[13px] font-normal text-subtle">{plural(list.length, 'task')} due</span></h3><ul className="mt-2 grid gap-2 md:grid-cols-2">{list.map((c) => <li key={c.id} className="flex items-center gap-3 rounded-xl border bg-card p-3"><Avatar name={c.assignee?.name} className="size-8" /><div className="min-w-0 flex-1"><Link to={`/tasks/${c.id}`} className="font-medium hover:underline">{c.title}</Link><p className="truncate text-[13px] text-subtle">{c.assignee?.name} · {c.workstream}</p></div><StatusBadge status={c.status} /></li>)}</ul></li>)}</ol>;
}

/** The whole journey on one page: each stage with its plan, progress and milestone. */
function Stages({ data, zone }) {
  return <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{data.stages.map((s) => {
    const late = !s.clearedAt && new Date(s.plannedEnd) < new Date();
    return <li key={s.order} className={cn('flex flex-col rounded-[14px] border p-4', s.state === 'locked' && 'bg-hover/50')}><div className="flex items-center justify-between"><span className="grid size-9 place-items-center rounded-full bg-primary-soft font-display font-semibold text-primary-text">{s.order}</span>{s.state === 'cleared' ? <CircleCheck className="size-5 text-success" aria-hidden /> : s.state === 'locked' ? <Lock className="size-4 text-subtle" aria-hidden /> : null}</div><h3 className="mt-3 font-semibold">{s.title}</h3><p className="mt-1 text-[13px] text-subtle">{plural(s.tasks, 'task')}, {plural(s.total, 'activity', 'activities')}</p><div className="mt-auto pt-4"><ProgressBar value={s.clearance} label={`${s.title} cleared`} /><p className="mt-2 text-[13px]">{s.completion}% complete</p><p className="mt-2 flex items-center gap-1.5 border-t pt-2 text-[13px]"><Flag className="size-3.5 shrink-0" aria-hidden />{s.clearedAt ? `Cleared ${shortDate(s.clearedAt, zone)}, planned ${shortDate(s.plannedEnd, zone)}` : <span className={cn(late && 'font-medium text-danger-text')}>Planned for {shortDate(s.plannedEnd, zone)}{late && ', late'}</span>}</p></div></li>;
  })}</ol>;
}

function Flow({ data }) {
  const [stage, setStage] = useState(String(data.stages.find((s) => s.state === 'open')?.order ?? data.stages[0]?.order ?? ''));
  const { nodes, edges } = useMemo(() => {
    const cards = data.cards.filter((c) => !stage || String(c.stage.order) === stage);
    const ids = new Set(cards.map((c) => c.id));
    return {
      nodes: cards.map((c) => ({ id: c.id, data: { content: <Link to={`/tasks/${c.id}`} className="flex h-full flex-col justify-center rounded-xl border bg-card px-3 py-2 hover:border-primary"><span className="line-clamp-2 text-[13px] leading-4.5 font-medium">{c.title}</span><span className="mt-1 flex items-center gap-1.5 text-xs text-subtle"><span className="size-2 rounded-full" style={{ background: statusOf(c.status).color }} />{statusOf(c.status).label}</span></Link> } })),
      edges: cards.flatMap((c) => c.dependsOn.filter((d) => ids.has(d)).map((d) => ({ id: `${d}-${c.id}`, source: d, target: c.id }))),
    };
  }, [data, stage]);
  return <><div className="mb-3"><FilterSelect label="Stages" value={stage} onChange={setStage} options={data.stages.map((s) => ({ value: String(s.order), label: s.title }))} /></div><FlowGraph label="Task dependencies" nodes={nodes} edges={edges} /></>;
}

/** Who passes work to whom: project manager, people and the checkers of their work. */
function Team({ project }) {
  const { nodes, edges } = useMemo(() => {
    const box = (title, sub, strong) => <div className={cn('flex h-full flex-col justify-center rounded-xl border bg-card px-3', strong && 'border-primary bg-primary-soft')}><span className="truncate text-[13px] font-semibold">{title}</span><span className="truncate text-xs text-subtle">{sub}</span></div>;
    const people = new Map();
    const doers = project.allocations.filter((a) => !a.role.includes('>')), checks = project.allocations.filter((a) => a.role.includes('>'));
    for (const a of project.allocations) if (a.employee) people.set(a.employee.id, a.employee);
    const doerOf = (role) => doers.find((d) => d.role === role)?.employee?.id;
    const links = new Map();
    for (const d of doers) if (d.employee) links.set(`pm-${d.employee.id}`, { id: `pm-${d.employee.id}`, source: 'pm', target: d.employee.id });
    for (const c of checks) { const from = doerOf(c.role.split('>')[0]); if (from && c.employee) links.set(`${from}-${c.employee.id}-check`, { id: `${from}-${c.employee.id}-check`, source: from, target: `check-${c.employee.id}` }); }
    const checkers = new Map(checks.filter((c) => c.employee).map((c) => [c.employee.id, c.employee]));
    const doing = new Set(doers.map((d) => d.employee?.id));
    return { edges: [...links.values()], nodes: [{ id: 'pm', data: { content: box(project.projectManager?.name, 'Project manager, assigns and completes', true) } }, ...[...people.values()].filter((p) => doing.has(p.id)).map((p) => ({ id: p.id, data: { content: box(p.name, `Does: ${p.designation}`) } })), ...[...checkers.values()].map((p) => ({ id: `check-${p.id}`, data: { content: box(p.name, 'Checks the work') } }))] };
  }, [project]);
  return <FlowGraph label="Pod flow" nodes={nodes} edges={edges} />;
}

function Rules({ data }) {
  const now = new Date();
  const open = data.cards.filter((c) => !['completed', 'skipped', 'deferred'].includes(c.status));
  const gaps = [
    ['No one is assigned to do it', open.filter((c) => !c.assignee)], ['Past the due date', open.filter((c) => new Date(c.dueDate) < now)], ['Should have started but is blocked', open.filter((c) => c.status === 'waiting' && new Date(c.plannedStartDate) < now)],
    ['Planned to start before the work it waits for is due', open.filter((c) => c.dependsOn.some((d) => { const p = data.cards.find((x) => x.id === d); return p && !['completed', 'skipped'].includes(p.status) && new Date(p.dueDate) - new Date(c.plannedStartDate) > DAY; }))], ['Set aside for later, still holding others back', data.cards.filter((c) => c.status === 'deferred' && data.cards.some((x) => x.dependsOn.includes(c.id)))],
  ].filter(([, list]) => list.length);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section><h3 className="mb-2 font-semibold">How work moves</h3><ul className="list-disc space-y-1.5 pl-5"><li>A task opens when everything it waits for is completed or skipped, and every earlier stage is cleared.</li><li>Tasks that do not wait for each other can run at the same time.</li><li>Someone other than the person doing the work checks it. Then the project manager marks it done.</li><li>Skipped work counts as cleared. Work moved to later does not.</li><li>Completion counts finished activities. Skipped ones are shown separately.</li>{data.requireSignOff && <li>The project manager signs off each stage before the next one opens.</li>}</ul></section>
      <section><h3 className="mb-2 font-semibold">Gaps to look at</h3>{gaps.length ? <ul className="space-y-3">{gaps.map(([title, list]) => <li key={title} className="rounded-[14px] border p-3"><p className="flex items-center gap-2 font-medium"><CircleAlert className="size-4 text-warning" aria-hidden />{title} ({list.length})</p><ul className="mt-1 list-disc pl-9 text-[13px]">{list.slice(0, 6).map((c) => <li key={c.id}><Link className="hover:underline" to={`/tasks/${c.id}`}>{c.title}</Link></li>)}{list.length > 6 && <li>and {list.length - 6} more</li>}</ul></li>)}</ul> : <p className="flex items-center gap-2"><CircleCheck className="size-4 text-success" aria-hidden />Nothing needs attention.</p>}</section>
    </div>
  );
}

export function Roadmap({ project }) {
  const [view, setView] = useState('gantt');
  const query = useGet(`/projects/${project.id}/roadmap`);
  const zone = useBasics()?.timeZone;
  const Body = { gantt: Gantt, days: Days, stages: Stages, flow: Flow, team: Team, rules: Rules }[view];
  return <SectionCard title="Roadmap" description="Planned dates against what happened"><Tabs label="Roadmap views" tabs={VIEWS} value={view} onChange={setView} className="mb-4" /><QueryView query={query}>{(data) => <Suspense fallback={<Skeleton className="h-96" />}><Body data={data} zone={zone} project={project} /></Suspense>}</QueryView></SectionCard>;
}
