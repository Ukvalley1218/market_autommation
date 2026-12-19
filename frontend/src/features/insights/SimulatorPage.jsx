import { useState } from 'react';
import { Card, SectionCard } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { DataForm } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGet, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { cn } from '@/utils/cn';
import { hours, plural } from '@/utils/format';

const shade = (v) => (v === null ? 'bg-danger-solid text-white' : v > 100 ? 'bg-danger-solid text-white' : v > 85 ? 'bg-amber-200 text-amber-950' : v > 50 ? 'bg-teal-200 text-teal-950' : v > 0 ? 'bg-teal-100 text-teal-950' : 'text-subtle');

export default function SimulatorPage() {
  useTitle('Workload simulator');
  const options = useGet('/workload/options');
  const { run } = useSend();
  const [result, setResult] = useState(null);
  const simulate = async ({ ...v }) => {
    const extraPeople = Object.fromEntries(Object.entries(v).filter(([k, n]) => k.startsWith('role:') && n > 0).map(([k, n]) => [k.slice(5), n]));
    const body = Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('role:')));
    setResult(await run('/workload/simulate', { ...body, extraPeople }));
  };
  return (
    <>
      <PageHeader title="Workload simulator" description="See what would happen if more projects started. Nothing here changes real projects or people." />
      <QueryView query={options}>
        {({ templates, roles }) => (
          <div className="grid items-start gap-4 xl:grid-cols-[360px_1fr]">
            <SectionCard title="What if">
              <DataForm submitLabel="Simulate" onSubmit={simulate} values={{ template: templates.length === 1 ? templates[0].id : '', projects: 2, startGap: 5, extraPods: 0, hoursPerDay: 8, effortFactor: 1, defaultMinutes: 60 }}
                fields={[{ name: 'template', label: 'Workflow', type: 'select', required: true, wide: true, options: templates.map((t) => ({ value: t.id, label: t.name })) }, { name: 'projects', label: 'New projects', type: 'number', min: 1, max: 6, required: true }, { name: 'startGap', label: 'Days between starts', type: 'number', min: 0, max: 10, required: true }, { name: 'extraPods', label: 'Extra pods', type: 'number', min: 0, max: 5, required: true }, { name: 'hoursPerDay', label: 'Hours a day', type: 'number', min: 1, max: 16, step: 0.5, required: true }, { name: 'effortFactor', label: 'Effort factor', type: 'number', min: 0.1, max: 5, step: 0.1, required: true, hint: '1.2 means 20% more.' }, { name: 'defaultMinutes', label: 'Minutes if unknown', type: 'number', min: 0, required: true, hint: 'For tasks with no estimate.' }, ...roles.map((r) => ({ name: `role:${r.key}`, label: `Extra ${r.key}`, type: 'number', min: 0, max: 20, hideOptional: true, hint: r.name }))]} />
            </SectionCard>
            {result ? (
              <div className="min-w-0 space-y-4">
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[['Planned days', result.days], ['Total effort', hours(result.totalMinutes)], ['Roles over capacity', result.rows.filter((r) => r.peak === null || r.peak > 100).length], ['Longest delay', plural(result.delayDays, 'day')]].map(([k, v]) => <Card key={k} className="flex flex-col-reverse p-4"><dt className="text-[13px] text-subtle">{k}</dt><dd className="font-display text-2xl font-semibold">{v}</dd></Card>)}</dl>
                {result.withoutEstimate > 0 && <p className="text-[13px] text-on-canvas">{plural(result.withoutEstimate, 'task')} had no estimate, so the value you chose was used.</p>}
                <SectionCard title="Who would be needed">{result.hires.length ? <ul className="list-disc space-y-1 pl-5">{result.hires.map((h) => <li key={`${h.role}${h.pod}`}>{h.more} more {h.name} in {h.pod === 'Shared' ? 'the shared team' : h.pod} to keep every day within capacity</li>)}</ul> : <p>The current team covers this plan.</p>}</SectionCard>
                <SectionCard title="Load by role and day" description="Share of capacity used. Red is more than people can do, or no one in that role.">
                  <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Load by role and day"><table className="w-full border-separate border-spacing-1 text-xs"><thead><tr className="text-subtle"><th scope="col" className="sticky left-0 z-10 min-w-44 bg-card text-left font-medium">Role</th><th scope="col" className="font-medium">People</th><th scope="col" className="font-medium">Peak</th>{Array.from({ length: result.days }, (_, i) => <th key={i} scope="col" className="min-w-9 font-medium">{i}</th>)}</tr></thead>
                    <tbody>{result.rows.map((r) => <tr key={`${r.role}${r.pod}`}><th scope="row" className="sticky left-0 z-10 bg-card pr-2 text-left font-normal"><span className="block text-[13px] font-medium">{r.name}</span><span className="text-subtle">{r.pod}</span></th><td className="text-center">{r.people}</td><td className="text-center font-semibold">{r.peak === null ? 'None' : `${r.peak}%`}</td>{r.days.map((d, i) => <td key={i} className={cn('h-8 rounded text-center tabular-nums', shade(d))}>{d === null ? '!' : d || ''}</td>)}</tr>)}</tbody></table></div>
                </SectionCard>
                <SectionCard title="Projects per pod"><ul className="divide-y">{result.pods.map((p) => <li key={p.pod} className="flex justify-between py-2"><span className="font-medium">{p.pod}</span><span className="text-[13px] text-subtle">{plural(p.projects, 'project')}, {plural(p.overloaded, 'role')} over capacity</span></li>)}</ul></SectionCard>
              </div>
            ) : <Card><EmptyState title="Nothing simulated yet">Set the numbers and choose Simulate. Only a published workflow can be used.</EmptyState></Card>}
          </div>
        )}
      </QueryView>
    </>
  );
}
