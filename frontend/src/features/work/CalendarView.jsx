import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorState } from '@/components/feedback/States';
import { useBasics, useGet } from '@/hooks/useData';
import { cn } from '@/utils/cn';

const TYPES = { task: ['Task due', '#2563eb'], review: ['In review', '#a855f7'], recurring: ['Recurring', '#0d9488'], meeting: ['Meeting', '#d97706'], milestone: ['Stage ends', '#64748b'], go_live: ['Go-live', '#16a34a'], leave: ['Away', '#f97316'], holiday: ['Holiday', '#ef4444'] };

/** Month, week, day and agenda. Types can be switched off in the legend. */
export default function CalendarView({ filters = {} }) {
  const basics = useBasics();
  const navigate = useNavigate();
  const [range, setRange] = useState(null);
  const [hidden, setHidden] = useState([]);
  const query = useGet(range && '/calendar', { ...range, ...filters });
  const isPhone = window.matchMedia('(max-width: 640px)').matches;
  if (!basics) return null;
  const events = (query.data ?? []).filter((e) => !hidden.includes(e.type)).map((e) => ({
    id: e.id, title: e.title, start: e.start ?? e.date, end: e.end ?? e.endDate, allDay: !e.start, extendedProps: e, display: e.type === 'holiday' ? 'background' : 'auto', backgroundColor: `${TYPES[e.type][1]}26`, borderColor: TYPES[e.type][1], textColor: 'var(--ink)',
  }));
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Show or hide">
        {Object.entries(TYPES).map(([key, [label, color]]) => <button key={key} type="button" aria-pressed={!hidden.includes(key)} onClick={() => setHidden((h) => (h.includes(key) ? h.filter((x) => x !== key) : [...h, key]))} className={cn('flex h-8 items-center gap-2 rounded-full border bg-card px-3 text-xs font-medium pointer-coarse:h-11', hidden.includes(key) && 'text-subtle line-through opacity-60')}><span className="size-2 rounded-full" style={{ background: color }} aria-hidden />{label}</button>)}
      </div>
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      <div className="gv-calendar rounded-card border bg-card p-3 sm:p-4" aria-busy={query.isFetching}>
        <FullCalendar plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]} initialView={isPhone ? 'listWeek' : 'dayGridMonth'} timeZone="UTC" locale="en-gb" firstDay={1} height="auto" dayMaxEvents={4} navLinks
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek' }} buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'Agenda' }}
          datesSet={({ start, end }) => { const key = (d) => d.toISOString().slice(0, 10); setRange({ from: key(start), to: key(new Date(+end - 86_400_000)) }); }}
          events={events.map((e) => (e.allDay ? e : { ...e, start: inZone(e.start, basics.timeZone), end: inZone(e.end, basics.timeZone) }))}
          eventClick={({ event, jsEvent }) => { jsEvent.preventDefault(); if (event.extendedProps.link) navigate(event.extendedProps.link); }}
          eventContent={({ event, timeText }) => <span className="block truncate px-1 text-xs" title={[TYPES[event.extendedProps.type]?.[0], event.title, event.extendedProps.detail].filter(Boolean).join(' · ')}>{timeText && <b className="mr-1">{timeText}</b>}{event.title}</span>} />
      </div>
    </div>
  );
}
/** Shows an instant at the organisation's local time, whatever zone the browser is in. */
function inZone(instant, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
}
