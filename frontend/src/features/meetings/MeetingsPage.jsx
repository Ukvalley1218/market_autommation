import { ExternalLink, ListPlus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FormModal } from '@/components/forms/FormModal';
import { col, ResourcePage } from '@/components/tables/ResourcePage';
import { Button } from '@/components/ui/Button';
import { Details } from '@/components/ui/Controls';
import { StatusBadge } from '@/components/ui/Display';
import { inputClass } from '@/components/ui/Field';
import { DetailDrawer } from '@/components/ui/Overlay';
import { useBasics, useGet, useOptions, usePeople, useSend } from '@/hooks/useData';
import { useCan } from '@/stores/auth';
import { day, meetingTime } from '@/utils/format';
import { optionsOf } from '@/utils/status';

const TYPES = { internal: 'Internal', client: 'Client', project: 'Project', strategy: 'Strategy', review: 'Review', operations: 'Operations' };
/** datetime-local uses the browser's zone, as people expect when typing a time. */
const toLocal = (iso) => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

function Actions({ meeting, canEdit }) {
  const { options } = usePeople();
  const { run, act, busy } = useSend();
  const [draft, setDraft] = useState({ title: '', owner: '', dueDate: '' });
  const [converting, setConverting] = useState(null);
  const items = meeting.actionItems.map((i) => ({ id: i.id, title: i.title, owner: i.owner?.id, dueDate: i.dueDate }));
  const save = (actionItems) => act(`/meetings/${meeting.id}`, { actionItems, version: meeting.version }, { method: 'PATCH' });
  return (
    <section>
      <h3 className="mb-2 font-semibold">Actions</h3>
      {!meeting.actionItems.length && <p className="text-[13px] text-subtle">No actions yet.</p>}
      <ul className="divide-y">{meeting.actionItems.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-2 py-2"><div className="min-w-40 flex-1"><p className="font-medium">{i.title}</p><p className="text-[13px] text-subtle">{i.owner?.name ?? 'No owner'}{i.dueDate && `, due ${day(i.dueDate)}`}</p></div>
          {i.task ? <Link to={`/tasks/${i.task.id}`} className="text-[13px] font-medium underline">{i.task.code}</Link> : canEdit && <>{meeting.project && <Button size="sm" variant="outline" onClick={() => setConverting(i)}><ListPlus />Make a task</Button>}<Button size="icon" variant="ghost" aria-label={`Remove ${i.title}`} disabled={busy} onClick={() => save(items.filter((x) => x.id !== i.id))}><Trash2 /></Button></>}</li>
      ))}</ul>
      {canEdit && (
        <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await save([...items, { title: draft.title, owner: draft.owner || null, dueDate: draft.dueDate }])) setDraft({ title: '', owner: '', dueDate: '' }); }}>
          <input aria-label="New action" placeholder="New action" className={`${inputClass} sm:col-span-2`} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <select aria-label="Owner" className={inputClass} value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })}><option value="">Owner</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          <input type="date" aria-label="Due date" className={inputClass} value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
          <Button type="submit" variant="outline" size="sm" disabled={draft.title.trim().length < 2 || busy} className="justify-self-start"><Plus />Add action</Button>
        </form>
      )}
      <FormModal open={Boolean(converting)} onClose={() => setConverting(null)} title="Make a task" description="The owner does it. Choose who checks it." submitLabel="Create task" fields={[{ name: 'checker', label: 'Checked by', type: 'select', options, required: true, wide: true }]} onSubmit={async (v) => { const t = await run(`/meetings/${meeting.id}/actions/${converting.id}/task`, v); toast.success(`Created ${t.code}`); }} />
    </section>
  );
}

function MeetingDetail({ id }) {
  const { data: m } = useGet(`/meetings/${id}`);
  const can = useCan();
  const zone = useBasics()?.timeZone;
  const { run } = useSend();
  const [editing, setEditing] = useState(false);
  if (!m) return null;
  return (
    <div className="space-y-6 p-5">
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={m.status} />{m.link && <Button asChild size="sm"><a href={m.link} target="_blank" rel="noreferrer"><ExternalLink />Join</a></Button>}{can('meetings.edit') && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Write minutes</Button>}</div>
      <Details items={[['When', `${meetingTime(m.startsAt, zone)} · ${m.durationMinutes} min`], ['Type', TYPES[m.type]], ['Project', m.project?.name], ['Client', m.client?.companyName], ['Organiser', m.organizer?.name], ['People', m.participants.map((p) => p.name).join(', ')]]} />
      {[['Agenda', m.agenda], ['Minutes', m.minutes], ['Decisions', m.decisions]].filter(([, v]) => v).map(([label, v]) => <section key={label}><h3 className="mb-1 font-semibold">{label}</h3><p className="whitespace-pre-wrap">{v}</p></section>)}
      <Actions meeting={m} canEdit={can('meetings.edit')} />
      <FormModal open={editing} onClose={() => setEditing(false)} title="Minutes and decisions" success="Minutes saved" submitLabel="Save minutes" values={m} fields={[{ name: 'minutes', label: 'Minutes', type: 'textarea', rows: 7 }, { name: 'decisions', label: 'Decisions', type: 'textarea', rows: 4 }, { name: 'status', label: 'Status', type: 'select', options: optionsOf('scheduled', 'held', 'cancelled'), required: true }, { name: 'followUpDate', label: 'Follow-up date', type: 'date', empty: '' }]} onSubmit={(v) => run(`/meetings/${id}`, { ...v, version: m.version }, 'PATCH')} />
    </div>
  );
}

export function MeetingsList({ fixed = {}, embedded = true }) {
  const [search, setSearch] = useSearchParams();
  const open = search.get('open');
  const setOpen = (id) => setSearch((s) => { const n = new URLSearchParams(s); if (id) n.set('open', id); else n.delete('open'); return n; }, { replace: true });
  const zone = useBasics()?.timeZone;
  const { options } = usePeople();
  const can = useCan();
  const projects = useOptions(!fixed.project && can('projects.view') ? '/projects' : null);
  const clients = useOptions(!fixed.client && can('clients.view') ? '/clients' : null, (c) => c.companyName);
  return (
    <>
      <ResourcePage embedded={embedded} wide title="Meetings" noun="meeting" description="Agendas, minutes, decisions and follow-up actions" path="/meetings" fixed={fixed} defaultSort="-startsAt" can={{ create: 'meetings.create', edit: 'meetings.edit', remove: 'meetings.delete' }}
        filters={[{ name: 'status', label: 'Statuses', options: optionsOf('scheduled', 'held', 'cancelled') }, { name: 'type', label: 'Types', options: Object.entries(TYPES).map(([value, label]) => ({ value, label })) }]}
        fields={[{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'startsAt', label: 'Starts', type: 'datetime', required: true }, { name: 'durationMinutes', label: 'Length in minutes', type: 'number', min: 5, required: true }, { name: 'type', label: 'Type', type: 'select', required: true, options: Object.entries(TYPES).map(([value, label]) => ({ value, label })) }, { name: 'link', label: 'Video link', type: 'url' }, ...(fixed.project ? [] : [{ name: 'project', label: 'Project', type: 'select', options: projects, empty: null }]), ...(fixed.client ? [] : [{ name: 'client', label: 'Client', type: 'select', options: clients, empty: null }]), { name: 'participants', label: 'People', type: 'multi', options }, { name: 'agenda', label: 'Agenda', type: 'textarea' }]}
        toForm={(m) => ({ type: 'internal', durationMinutes: 60, ...m, participants: (m.participants ?? []).map((p) => p.id), startsAt: m.startsAt && toLocal(m.startsAt) })} toBody={(v) => ({ ...v, startsAt: new Date(v.startsAt).toISOString() })}
        columns={[col('title', 'Meeting', (m) => <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen(m.id)}>{m.title}</button>, true), col('startsAt', 'When', (m) => <span className="whitespace-nowrap">{meetingTime(m.startsAt, zone)}</span>, true), col('type', 'Type', (m) => TYPES[m.type]), col('project', 'Project', (m) => m.project?.name ?? m.client?.companyName ?? ''), col('actionsDone', 'Actions', (m) => m.actionItems.length || ''), col('status', 'Status', (m) => <StatusBadge status={m.status} />)]} />
      <DetailDrawer open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)} title="Meeting">{open && <MeetingDetail id={open} />}</DetailDrawer>
    </>
  );
}
export default function MeetingsPage() { return <MeetingsList embedded={false} />; }
