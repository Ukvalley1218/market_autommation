import { useQuery } from '@tanstack/react-query';
import { FlaskConical, RefreshCw, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BentoGrid, Card } from '@/components/cards/Card';
import { MetricCard } from '@/components/cards/MetricCard';
import { ErrorState } from '@/components/feedback/States';
import { Button } from '@/components/ui/Button';
import { ProgressRing, Skeleton } from '@/components/ui/Display';
import { useTitle } from '@/hooks/useTitle';
import { request } from '@/services/api';
import { useCan, useUser } from '@/stores/auth';
import { day, number, plural } from '@/utils/format';
import { KPI, LAYOUTS } from './layouts';
import { RecordsDrawer } from './RecordsDrawer';
import { WIDGETS } from './widgets';

const greeting = (timeZone) => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

function highlights({ kpis, projects, variant }) {
  const offTrack = projects.filter((p) => p.health === 'off_track').length;
  const needs = [kpis.overdueTasks && plural(kpis.overdueTasks, 'overdue task'), kpis.pendingReviews && `${plural(kpis.pendingReviews, 'review')} waiting`, kpis.blockedTasks && plural(kpis.blockedTasks, 'blocked task')].filter(Boolean);
  const summary = needs.length ? `${new Intl.ListFormat('en', { type: 'conjunction' }).format(needs)} to look at today.` : 'Nothing is overdue, blocked or waiting for review.';
  return offTrack && !['employee', 'checker'].includes(variant) ? `${summary} ${plural(offTrack, 'project is', 'projects are')} off track.` : summary;
}

function WelcomeBanner({ data, openMetric, refresh, refreshing }) {
  const user = useUser();
  const can = useCan();
  return (
    <section className="relative overflow-hidden rounded-card bg-banner p-6 text-white md:col-span-6 xl:col-span-8">
      <svg aria-hidden className="absolute inset-y-0 right-0 hidden h-full w-1/2 sm:block" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMid slice">
        {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M40 ${210 + i * 8} Q 170 ${150 - i * 22} 260 ${120 - i * 16} T 420 ${30 - i * 24}`} fill="none" stroke="#99f6e4" strokeOpacity={0.34 - i * 0.05} strokeWidth="1.5" />)}
      </svg>
      <div className="relative flex h-full flex-col">
        <p className="text-sm text-teal-50">{day(data.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <h1 className="mt-1 font-display text-[26px] leading-9 font-semibold">{greeting(data.timeZone)}, {user.name.split(' ')[0]}</h1>
        <p className="mt-2 max-w-lg text-[15px] text-teal-50">{highlights(data)}</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-6">
          {data.kpis.overdueTasks > 0 && <Button variant="banner" onClick={() => openMetric('overdueTasks')}>Review overdue tasks</Button>}
          {can('users.create') && <Button asChild variant="bannerQuiet"><Link to="/users?invite=1"><UserPlus aria-hidden />Invite a person</Link></Button>}
          <Button variant="bannerQuiet" onClick={refresh} disabled={refreshing}><RefreshCw className={refreshing ? 'animate-spin' : ''} aria-hidden />Refresh</Button>
        </div>
      </div>
    </section>
  );
}

function CompletionCard({ kpis }) {
  return (
    <Card className="flex items-center gap-6 p-6 md:col-span-6 xl:col-span-4">
      <ProgressRing value={kpis.completion} label={`${kpis.completion}% of activities completed`}><span className="font-display text-[28px] leading-8 font-semibold tabular-nums">{kpis.completion}%</span><span className="block text-xs text-subtle">complete</span></ProgressRing>
      <div className="min-w-0">
        <h2 className="font-display text-[15px] font-semibold">Overall completion</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {[['Completed', kpis.completed], ['Skipped', kpis.skipped], ['All activities', kpis.total]].map(([k, v]) => <div key={k} className="contents"><dt className="text-subtle">{k}</dt><dd className="text-right font-semibold tabular-nums">{number(v)}</dd></div>)}
        </dl>
        <p className="mt-3 border-t pt-2.5 text-[13px] text-subtle">{kpis.clearance}% cleared, counting skipped work</p>
      </div>
    </Card>
  );
}

const DashboardSkeleton = () => (
  <div role="status"><span className="sr-only">Loading your dashboard</span>
    <BentoGrid><Skeleton className="h-52 rounded-card md:col-span-6 xl:col-span-8" /><Skeleton className="h-52 rounded-card md:col-span-6 xl:col-span-4" />{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-36 rounded-card md:col-span-2" />)}<Skeleton className="h-80 rounded-card md:col-span-6 xl:col-span-8" /><Skeleton className="h-80 rounded-card md:col-span-6 xl:col-span-4" /></BentoGrid>
  </div>
);

export default function DashboardPage() {
  useTitle('Overview');
  const [metric, setMetric] = useState(null);
  const query = useQuery({ queryKey: ['dashboard'], queryFn: () => request('/dashboard'), refetchInterval: 60_000 });
  if (query.isPending) return <DashboardSkeleton />;
  if (!query.data) return <ErrorState error={query.error} onRetry={query.refetch} title="The dashboard could not be loaded" className="pt-20" />;
  const data = query.data.data;
  const layout = LAYOUTS[data.variant];
  return (
    <>
      {query.isError && <p role="alert" className="mb-4 rounded-control border border-warning/50 bg-warning/10 px-4 py-2.5 text-[13px]">Showing earlier figures. {query.error.message}</p>}
      {data.hasDemoData && <p className="mb-4 flex items-center gap-2 rounded-control border bg-card px-4 py-2.5 text-[13px]"><FlaskConical className="size-4 shrink-0 text-subtle" aria-hidden /><span><b className="font-semibold">Demonstration data.</b> The people, clients, projects and tasks below are fictional.</span></p>}
      <BentoGrid>
        <WelcomeBanner data={data} openMetric={setMetric} refresh={() => query.refetch()} refreshing={query.isFetching} />
        <CompletionCard kpis={data.kpis} />
        <div data-guide="numbers" className="grid grid-cols-2 gap-4 md:col-span-6 md:grid-cols-3 xl:col-span-12 xl:grid-cols-6">
          {layout.kpis.map((key) => {
            const k = KPI[key];
            return <MetricCard key={key} icon={k.icon} tone={k.tone} label={k.label} value={k.value ? k.value(data) : number(data.kpis[key])} note={k.note(data)} onOpen={k.value ? undefined : () => setMetric(key)}
              change={k.trend ? data.trend.change : null} changeLabel="vs earlier 7 days" spark={k.trend ? data.trend.days.map((d) => d.completed) : undefined} />;
          })}
        </div>
        {layout.widgets.map((key) => { const Widget = WIDGETS[key]; return <Widget key={key} data={data} openMetric={setMetric} />; })}
      </BentoGrid>
      <RecordsDrawer metric={metric} onClose={() => setMetric(null)} timeZone={data.timeZone} />
    </>
  );
}
