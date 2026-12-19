import { CalendarCheck, CircleCheckBig, ClipboardCheck, FolderKanban, Gauge, Send, UserCheck, UsersRound, Video } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { SectionCard } from '@/components/cards/Card';
import { ProjectCard } from '@/components/cards/ProjectCard';
import { WorkloadHeatmap } from '@/components/charts/WorkloadHeatmap';
import { EmptyState } from '@/components/feedback/States';
import { Button } from '@/components/ui/Button';
import { Avatar, Pill, ProgressBar, Skeleton, StatusBadge } from '@/components/ui/Display';
import { cn } from '@/utils/cn';
import { ago, day, hours, meetingTime, plural, shortDate } from '@/utils/format';

const TrendChart = lazy(() => import('@/components/charts/TrendChart'));
const StatusDonut = lazy(() => import('@/components/charts/StatusDonut'));
const half = 'md:col-span-6 xl:col-span-8';
const third = 'md:col-span-3 xl:col-span-4';

/** Rows shared by deadlines, reviews and blocked work. `right` draws the trailing detail. */
function TaskRows({ rows, right, empty }) {
  if (!rows.length) return empty;
  return (
    <ul className="-my-2 divide-y">
      {rows.map((t) => (
        <li key={t.id} className="flex items-center gap-3 py-2.5">
          <div className="min-w-0 flex-1"><p className="truncate font-medium" title={t.title}>{t.title}</p><p className="truncate text-[13px] text-subtle" title={t.subtitle}>{t.subtitle}</p></div>
          <div className="shrink-0 text-right text-[13px]">{right(t)}</div>
        </li>
      ))}
    </ul>
  );
}
const SeeAll = ({ show, onClick, label }) => (show ? <Button variant="ghost" size="sm" className="-mt-1.5 -mr-2" onClick={onClick} aria-label={label}>See all</Button> : null);

function Trend({ data }) {
  const [table, setTable] = useState(false);
  return (
    <SectionCard title="Task completion" description="Work completed and work that fell due, last 14 days" className={half} action={<Button variant="ghost" size="sm" className="-mt-1.5 -mr-2" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'View chart' : 'View table'}</Button>}>
      {table ? (
        <div className="max-h-70 overflow-y-auto" tabIndex={0} role="region" aria-label="Task completion table">
          <table className="w-full text-[13px]"><thead><tr className="text-subtle"><th scope="col" className="py-1.5 text-left font-medium">Day</th><th scope="col" className="text-right font-medium">Completed</th><th scope="col" className="text-right font-medium">Due</th></tr></thead>
            <tbody>{data.trend.days.map((d) => <tr key={d.date} className="border-t"><td className="py-1.5">{day(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td><td className="text-right tabular-nums">{d.completed}</td><td className="text-right tabular-nums">{d.due}</td></tr>)}</tbody></table>
        </div>
      ) : <Suspense fallback={<Skeleton className="h-70" />}><TrendChart days={data.trend.days} /></Suspense>}
    </SectionCard>
  );
}

function Status({ data }) {
  return (
    <SectionCard title="Task status" description="Every activity you can see" className={third} bodyClassName="grid items-center">
      {data.kpis.total ? <Suspense fallback={<Skeleton className="h-40" />}><StatusDonut counts={data.statusCounts} /></Suspense> : <EmptyState title="No tasks yet">Tasks appear here once a project starts.</EmptyState>}
    </SectionCard>
  );
}

function Performance({ data }) {
  const rows = data.projects.filter((p) => p.status !== 'on_hold');
  return (
    <SectionCard title="Project performance" description="Work completed. The line marks where the schedule should be today" className="md:col-span-6 xl:col-span-7">
      {rows.length ? (
        <ul className="space-y-4">
          {rows.map((p) => (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_2.5rem_5.5rem]">
              <span className="truncate font-medium" title={p.name}>{p.name}</span>
              <ProgressBar value={p.completion} marker={p.planned} label={`${p.name}: ${p.completion}% complete${p.planned === null ? '' : `, ${p.planned}% of the schedule has passed`}`} className="order-last col-span-2 sm:order-none sm:col-span-1" />
              <span className="hidden text-right font-semibold tabular-nums sm:block">{p.completion}%</span>
              <StatusBadge status={p.health} className="justify-self-end" />
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FolderKanban} title="No active projects" />}
    </SectionCard>
  );
}

function Pods({ data }) {
  const metrics = [['completion', 'Completion'], ['utilization', 'Utilization']];
  return (
    <SectionCard title="Pod comparison" description="Current projects and the next 5 working days" className="md:col-span-6 xl:col-span-5">
      {data.pods.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.pods.map((pod) => (
            <div key={pod.id} className="rounded-[14px] border p-4">
              <h3 className="font-semibold">{pod.name}</h3>
              <p className="text-[13px] text-subtle">{plural(pod.projects, 'project')} · {pod.members} available</p>
              {metrics.map(([key, label]) => (
                <div key={key} className="mt-4">
                  <p className="mb-1.5 flex justify-between text-[13px]"><span className="text-subtle">{label}</span><span className="font-semibold tabular-nums">{pod[key] === null ? '–' : `${pod[key]}%`}</span></p>
                  <ProgressBar value={pod[key] ?? 0} label={`${pod.name} ${label.toLowerCase()}`} tone={pod[key] > 100 ? 'bg-warning' : undefined} />
                </div>
              ))}
              <p className="mt-4 text-[13px] text-subtle">{plural(pod.overdue, 'overdue task')}</p>
            </div>
          ))}
        </div>
      ) : <EmptyState icon={UsersRound} title="No pods to compare" />}
    </SectionCard>
  );
}

function Projects({ data }) {
  const [all, setAll] = useState(false);
  const shown = all ? data.projects : data.projects.slice(0, 6);
  return (
    <SectionCard title="Projects in progress" description="Nearest due date first" className="md:col-span-6 xl:col-span-12" action={data.projects.length > 6 && <Button variant="ghost" size="sm" className="-mt-1.5 -mr-2" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${data.projects.length}`}</Button>}>
      {shown.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map((p) => <ProjectCard key={p.id} project={p} timeZone={data.timeZone} />)}</div> : <EmptyState icon={FolderKanban} title="No projects in progress">Projects you are part of appear here.</EmptyState>}
    </SectionCard>
  );
}

function Workload({ data }) {
  const { days, people, unestimated } = data.workload;
  return (
    <SectionCard title={people.length === 1 ? 'Your workload' : 'Team workload'} description="Estimated effort against capacity. Overdue work counts today" className={half}>
      {people.length ? <WorkloadHeatmap days={days} people={people} /> : <EmptyState icon={Gauge} title="No workload to show">Your account is not linked to an employee record.</EmptyState>}
      {unestimated > 0 && <p className="mt-3 text-[13px] text-subtle">{plural(unestimated, 'task')} without an estimate {unestimated === 1 ? 'is' : 'are'} not included.</p>}
    </SectionCard>
  );
}

function Bottlenecks({ data }) {
  return (
    <SectionCard title="Resource bottlenecks" description="More work planned than time available" className={third}>
      {data.bottlenecks.length ? (
        <ul className="-my-2 divide-y">
          {data.bottlenecks.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5"><Avatar name={p.name} /><div className="min-w-0 flex-1"><p className="truncate font-medium">{p.name}</p><p className="truncate text-[13px] text-subtle">{p.designation}</p></div>
              <div className="shrink-0 text-right text-[13px]"><p className="font-semibold tabular-nums">{hours(p.planned)} / {hours(p.capacity)}</p><p className="text-subtle">{p.capacity ? `${hours(p.planned - p.capacity)} over` : 'Not available'}</p></div></li>
          ))}
        </ul>
      ) : <EmptyState icon={UserCheck} title="Nobody is over capacity" />}
    </SectionCard>
  );
}

const Deadlines = ({ data, openMetric }) => (
  <SectionCard title="Upcoming deadlines" className={third} action={<SeeAll show={data.kpis.pendingTasks > data.deadlines.length} onClick={() => openMetric('pendingTasks')} label="See all pending tasks" />}>
    <TaskRows rows={data.deadlines} right={(t) => <><p className="font-medium">{shortDate(t.date, data.timeZone)}</p><StatusBadge status={t.status} className="mt-1" /></>} empty={<EmptyState icon={CalendarCheck} title="Nothing due soon" />} />
  </SectionCard>
);
const Reviews = ({ data, openMetric }) => (
  <SectionCard title="Pending reviews" className={third} action={<SeeAll show={data.kpis.pendingReviews > data.reviews.length} onClick={() => openMetric('pendingReviews')} label="See all pending reviews" />}>
    <TaskRows rows={data.reviews} right={(t) => <><p className="max-w-32 truncate font-medium" title={t.checker}>{t.checker}</p><p className="text-subtle">{ago(t.submittedAt)}</p></>} empty={<EmptyState icon={ClipboardCheck} title="No reviews waiting" />} />
  </SectionCard>
);
const Blocked = ({ data, openMetric }) => (
  <SectionCard title="Blocked activities" className={third} action={<SeeAll show={data.kpis.blockedTasks > data.blocked.length} onClick={() => openMetric('blockedTasks')} label="See all blocked tasks" />}>
    <TaskRows rows={data.blocked} right={(t) => <><p className="text-subtle">Planned start</p><p className="font-medium">{shortDate(t.date, data.timeZone)}</p></>} empty={<EmptyState icon={CircleCheckBig} title="Nothing is blocked" />} />
  </SectionCard>
);

const ACTIVITY = { completed: { icon: CircleCheckBig, verb: 'completed' }, submitted: { icon: Send, verb: 'submitted' } };
function RecentActivity({ data }) {
  return (
    <SectionCard title="Recent activity" className={third}>
      {data.activity.length ? (
        <ol>
          {data.activity.map((a, i) => {
            const { icon: Icon, verb } = ACTIVITY[a.type];
            return (
              <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
                {i < data.activity.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[15px] w-px bg-line" />}
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-text"><Icon className="size-4" aria-hidden /></span>
                <div className="min-w-0 text-[13px]"><p><span className="font-medium">{a.who}</span> {verb} <span className="font-medium">{a.task}</span></p><p className="text-subtle">{a.project} · {ago(a.at)}</p></div>
              </li>
            );
          })}
        </ol>
      ) : <EmptyState title="No activity yet" />}
    </SectionCard>
  );
}

const Meetings = ({ data }) => (
  <SectionCard title="Upcoming meetings" className={third}>
    {data.meetings.length ? (
      <ul className="-my-2 divide-y">{data.meetings.map((m) => <li key={m.id} className="flex items-center gap-3 py-2.5"><span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-indigo-100 text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-300"><Video className="size-4" aria-hidden /></span><div className="min-w-0"><p className="truncate font-medium">{m.title}</p><p className="truncate text-[13px] text-subtle">{meetingTime(m.startsAt, data.timeZone)}{m.project && ` · ${m.project}`}</p></div></li>)}</ul>
    ) : <EmptyState icon={Video} title="No meetings scheduled" />}
  </SectionCard>
);

const Vacancies = ({ data }) => (
  <SectionCard title="Vacant positions" description="Work goes to the backup until the seat is filled" className={third}>
    {data.vacancies.length ? (
      <ul className="-my-2 divide-y">{data.vacancies.map((v) => <li key={v.id} className="flex items-center gap-3 py-2.5"><Pill>{v.code}</Pill><div className="min-w-0 flex-1"><p className="truncate font-medium" title={v.title}>{v.title}</p><p className="truncate text-[13px] text-subtle">{v.pod} · {v.coveredBy ? `Covered by ${v.coveredBy.name ?? v.coveredBy.code}` : 'No backup set'}</p></div></li>)}</ul>
    ) : <EmptyState icon={UserCheck} title="Every position is filled" />}
  </SectionCard>
);

function MonthOverview({ data }) {
  const { month, days } = data.calendar;
  const first = new Date(`${month}T00:00:00Z`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const blanks = (first.getUTCDay() + 6) % 7;
  return (
    <SectionCard title={day(month, { month: 'long', year: 'numeric' })} description="Open deadlines and meetings" className={third}>
      <table className="w-full table-fixed text-center text-[13px]">
        <thead><tr className="text-xs text-subtle">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <th key={d} scope="col" className="pb-1.5 font-medium">{d}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: Math.ceil((blanks + count) / 7) }, (_, week) => (
            <tr key={week}>
              {Array.from({ length: 7 }, (_, i) => {
                const n = week * 7 + i - blanks + 1;
                if (n < 1 || n > count) return <td key={i} />;
                const key = `${month.slice(0, 8)}${String(n).padStart(2, '0')}`;
                const info = days[key];
                const text = info && [info.deadlines && plural(info.deadlines, 'deadline'), info.meetings && plural(info.meetings, 'meeting')].filter(Boolean).join(', ');
                return (
                  <td key={i} title={text || undefined} className="h-10">
                    <span aria-current={key === data.date ? 'date' : undefined} className={cn('mx-auto grid size-7 place-items-center rounded-full tabular-nums', key === data.date && 'bg-primary font-semibold text-on-primary')}>{n}</span>
                    <span className="flex h-1.5 justify-center gap-0.5" aria-hidden>{info?.deadlines > 0 && <span className="size-1.5 rounded-full bg-accent" />}{info?.meetings > 0 && <span className="size-1.5 rounded-full bg-secondary" />}</span>
                    {text && <span className="sr-only">{text}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-3 flex gap-4 text-xs text-subtle"><li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-accent" aria-hidden />Deadlines</li><li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-secondary" aria-hidden />Meetings</li></ul>
    </SectionCard>
  );
}

export const WIDGETS = { trend: Trend, status: Status, performance: Performance, pods: Pods, projects: Projects, workload: Workload, bottlenecks: Bottlenecks, deadlines: Deadlines, reviews: Reviews, blocked: Blocked, activity: RecentActivity, meetings: Meetings, vacancies: Vacancies, calendar: MonthOverview };
