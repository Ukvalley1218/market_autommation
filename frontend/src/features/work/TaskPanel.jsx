import { Bell, BellOff, Link2, Lock, Pencil, TriangleAlert, UserRoundCog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SectionCard } from '@/components/cards/Card';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Details } from '@/components/ui/Controls';
import { Avatar, Pill, ProgressBar, StatusBadge } from '@/components/ui/Display';
import { inputClass } from '@/components/ui/Field';
import { FileList } from '@/features/documents/FileList';
import { FileUploader } from '@/features/documents/FileUploader';
import { useBasics, useGet, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { ago, dateTime, hours, shortDate } from '@/utils/format';
import { EditTaskModal, ReassignModal, TaskActions } from './TaskActions';

/** Nested subtasks. A group shows a partly filled box while only some of its subtasks are done. */
function Subtasks({ task }) {
  const { act } = useSend();
  const [guess, setGuess] = useState({});
  const [skipping, setSkipping] = useState(null);
  const { run } = useSend();
  useEffect(() => setGuess({}), [task.subtasks]);
  const children = Map.groupBy(task.subtasks, (t) => t.parent);
  const leaves = (t) => (t.isLeaf ? [t] : (children.get(t.id) ?? []).flatMap(leaves));
  const isDone = (t) => guess[t.id] ?? t.ticked;
  const toggle = async (t, ticked) => {
    setGuess((g) => ({ ...g, ...Object.fromEntries(leaves(t).map((l) => [l.id, ticked])) }));
    if (!(await act(`/tasks/${t.id}/tick`, { ticked }))) setGuess({});
  };
  const row = (t, depth) => {
    const active = leaves(t).filter((l) => l.status !== 'skipped');
    const done = active.filter(isDone).length;
    const skipped = t.isLeaf && t.status === 'skipped';
    return (
      <li key={t.id}>
        <div className="flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11" style={{ paddingLeft: depth * 22 }}>
          <input type="checkbox" id={`s-${t.id}`} className="size-4 accent-primary" disabled={!task.canTick || skipped} checked={active.length > 0 && done === active.length} ref={(el) => { if (el) el.indeterminate = done > 0 && done < active.length; }} onChange={(e) => toggle(t, e.target.checked)} />
          <label htmlFor={`s-${t.id}`} className={cn('flex-1', !t.isLeaf && 'font-medium', skipped && 'text-subtle line-through')}>{t.title}{!t.isLeaf && <span className="ml-1.5 text-xs font-normal text-subtle">{done}/{active.length}</span>}</label>
          {skipped && t.reason && <span className="text-xs text-subtle">{t.reason}</span>}
          {t.isLeaf && task.canSkipSubtasks && (skipped ? t.skippedAlone && <Button variant="ghost" size="sm" onClick={() => act(`/tasks/${t.id}/skip-subtask`, { skip: false })}>Undo skip</Button> : !['submitted', 'checker_approved', 'completed', 'skipped'].includes(task.status) && <Button variant="ghost" size="sm" aria-label={`Skip ${t.title}`} onClick={() => setSkipping(t)}>Skip</Button>)}
        </div>
        {children.has(t.id) && <ul>{children.get(t.id).map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };
  if (!task.subtasks.length) return null;
  const { total, ticked } = task.checklist;
  return (
    <section>
      <div className="mb-2 flex items-center gap-3"><h3 className="font-semibold">Subtasks</h3><ProgressBar value={total ? (ticked / total) * 100 : 100} label="Subtasks done" className="max-w-40 flex-1" /><span className="text-[13px] text-subtle tabular-nums">{ticked} of {total}</span></div>
      <ul>{children.get(task.id)?.map((t) => row(t, 0))}</ul>
      <FormModal open={Boolean(skipping)} onClose={() => setSkipping(null)} title={`Skip “${skipping?.title}”`} fields={[{ name: 'reason', label: 'Reason', type: 'textarea', rows: 3, required: true }]} submitLabel="Skip subtask" onSubmit={(v) => run(`/tasks/${skipping.id}/skip-subtask`, { skip: true, ...v })} />
    </section>
  );
}

function Links({ title, tasks }) {
  if (!tasks.length) return null;
  return <div><h4 className="mb-1.5 text-[13px] text-subtle">{title}</h4><ul className="space-y-1">{tasks.map((t) => <li key={t.id} className="flex items-center gap-2"><Link2 className="size-3.5 shrink-0 text-subtle" aria-hidden /><Link to={`/tasks/${t.id}`} className="min-w-0 flex-1 truncate hover:underline">{t.title}</Link><StatusBadge status={t.status} /></li>)}</ul></div>;
}

function Comments({ task }) {
  const { run, busy } = useSend();
  const { data: users = [] } = useGet('/people/users', {}, { staleTime: 300_000 });
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const box = useRef(null);
  const typed = text.match(/@([\p{L}\d .]{0,30})$/u)?.[1];
  const matches = typed === undefined ? [] : users.filter((u) => u.name.toLowerCase().startsWith(typed.toLowerCase())).slice(0, 5);
  const send = async (e) => {
    e.preventDefault();
    try { await run(`/tasks/${task.id}/comments`, { text, mentions: users.filter((u) => text.includes(`@${u.name}`)).map((u) => u.id) }); setText(''); setError(null); } catch (err) { setError(err.details?.[0]?.message ?? err.message); }
  };
  return (
    <section>
      <h3 className="mb-2 font-semibold">Comments</h3>
      <ul className="space-y-3">{task.commentList.map((c) => <li key={c.id} className="flex gap-3"><Avatar name={c.author?.name} className="size-8" /><div className="min-w-0 flex-1"><p className="text-[13px]"><span className="font-medium">{c.author?.name}</span> <span className="text-subtle">{ago(c.createdAt)}</span></p><p className="break-words whitespace-pre-wrap">{c.text}</p></div></li>)}</ul>
      <form onSubmit={send} className="relative mt-3">
        <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Write a comment" placeholder="Write a comment. Type @ to mention someone." className={cn(inputClass, 'h-auto py-2')} />
        {matches.length > 0 && matches[0].name !== typed && <ul className="absolute bottom-full left-0 z-10 mb-1 w-64 rounded-xl border bg-elevated p-1 shadow-float">{matches.map((u) => <li key={u.id}><button type="button" className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-hover" onClick={() => { setText(text.replace(/@[^@]*$/, `@${u.name} `)); box.current.focus(); }}><Avatar name={u.name} className="size-6 text-[10px]" />{u.name}</button></li>)}</ul>}
        {error && <p role="alert" className="mt-1 text-[13px] text-danger-text">{error}</p>}
        <div className="mt-2 flex justify-end"><Button type="submit" size="sm" busy={busy} disabled={!text.trim()}>Comment</Button></div>
      </form>
    </section>
  );
}

const PAST = { assign: 'assigned this', take_back: 'took this back', start: 'started work', submit: 'submitted for review', approve: 'approved', request_changes: 'asked for changes', complete: 'marked this done', complete_external: 'recorded this as done elsewhere', skip: 'skipped this', undo_skip: 'undid the skip', defer: 'moved this to later', bring_back: 'brought this back', reopen: 'reopened this', reassign: 'changed the people', edited: 'edited the task', created: 'added this task', file_added: 'added a file', subtask_skipped: 'skipped a subtask', subtask_restored: 'restored a subtask', project_created: 'created the project', stage_signed_off: 'signed off a stage' };
export function History({ events, withTask }) {
  return (
    <ol className="space-y-3 border-l pl-4">
      {events.map((e) => (
        <li key={e.id} className="relative text-[13px]">
          <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-card bg-accent" aria-hidden />
          <p><span className="font-medium">{e.actor?.name ?? 'The system'}</span> {PAST[e.type] ?? e.type.replaceAll('_', ' ')}{withTask && e.task && <>: <Link to={`/tasks/${e.task.id}`} className="font-medium hover:underline">{e.task.title}</Link></>}{e.details?.name && ` (${e.details.name})`}{e.details?.stage && ` (${e.details.stage})`}</p>
          {e.reason && <p className="mt-0.5 rounded-lg bg-hover px-2.5 py-1.5">{e.reason}</p>}
          <p className="text-xs text-subtle">{dateTime(e.at)}</p>
        </li>
      ))}
    </ol>
  );
}

/** Everything about one task. Used as a page and opened inside the board. */
export function TaskPanel({ id, inline }) {
  const query = useGet(`/tasks/${id}`);
  const basics = useBasics();
  const can = useCan();
  const { act } = useSend();
  const [editing, setEditing] = useState(null);
  const zone = basics?.timeZone;
  useTitle(inline ? 'Project board' : query.data?.title ?? 'Task');
  return (
    <QueryView query={query}>
      {(t) => {
        const late = t.dueDate && !['completed', 'skipped', 'deferred'].includes(t.status) && new Date(t.dueDate) < new Date();
        const locked = ['submitted', 'checker_approved', 'completed', 'skipped'].includes(t.status);
        const header = (
          <div className="flex flex-wrap items-center gap-2">
            {t.canEdit && !['completed', 'skipped'].includes(t.status) && <Button variant="outline" size="sm" onClick={() => setEditing('edit')}><Pencil />Edit</Button>}
            {t.canReassign && <Button variant="outline" size="sm" onClick={() => setEditing('people')}><UserRoundCog />Change people</Button>}
            <Button variant="outline" size="sm" aria-pressed={t.isWatching} onClick={() => act(`/tasks/${t.id}/watch`, { watching: !t.isWatching })}>{t.isWatching ? <BellOff /> : <Bell />}{t.isWatching ? 'Stop watching' : 'Watch'}</Button>
          </div>
        );
        const main = (
          <div className="space-y-6">
            {t.blockedBy && (
              <div className="rounded-control border bg-hover p-3"><p className="flex items-center gap-2 font-medium"><Lock className="size-4" aria-hidden />This cannot start yet</p>
                <ul className="mt-1 list-disc pl-10 text-[13px]">{t.blockedBy.stageLocked && <li>An earlier stage is not finished.</li>}{t.blockedBy.tasks.map((b) => <li key={b.id}><Link to={`/tasks/${b.id}`} className="underline">{b.title}</Link> must be completed or skipped.</li>)}</ul></div>
            )}
            {t.status === 'changes_required' && t.reason && <div className="rounded-control border border-warning/50 bg-warning/10 p-3"><p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4" aria-hidden />Changes requested</p><p className="mt-1 whitespace-pre-wrap">{t.reason}</p></div>}
            {t.reason && ['skipped', 'deferred'].includes(t.status) && <p className="rounded-control bg-hover p-3 text-[13px]"><span className="font-medium">Reason: </span>{t.reason}</p>}
            <TaskActions task={t} />
            {t.description && <p className="whitespace-pre-wrap">{t.description}</p>}
            {t.acceptanceCriteria?.length > 0 && <section><h3 className="mb-1.5 font-semibold">Accepted when</h3><ul className="list-disc space-y-1 pl-5">{t.acceptanceCriteria.map((c) => <li key={c}>{c}</li>)}</ul></section>}
            <Subtasks task={t} />
            {t.submissions.length > 0 && (
              <section><h3 className="mb-2 font-semibold">Submissions and reviews</h3>
                <ol className="space-y-3">{t.submissions.map((s) => (
                  <li key={s.id} className="rounded-[14px] border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[13px]"><span className="font-medium">Submission {s.number}</span> <span className="text-subtle">{s.submittedBy?.name}, {dateTime(s.submittedAt, zone)}</span></p><StatusBadge status={s.decision ?? 'pending'} /></div>
                    {s.report && <p className="mt-2 break-words whitespace-pre-wrap">{s.report}</p>}
                    {s.decision && <p className="mt-2 border-t pt-2 text-[13px]"><span className="font-medium">{s.decidedBy?.name}</span>{s.comment ? `: ${s.comment}` : ''} <span className="text-subtle">{dateTime(s.decidedAt, zone)}</span></p>}</li>
                ))}</ol></section>
            )}
            <section><h3 className="mb-2 font-semibold">Files{t.evidenceRequired && <span className="ml-2 text-[13px] font-normal text-subtle">At least one is needed</span>}</h3>
              {t.files.length > 0 && <FileList files={t.files} locked={locked} />}
              {!locked && can('documents.create') && <div className="mt-2"><FileUploader compact details={{ task: t.id, category: 'evidence' }} /></div>}
              {locked && !t.files.length && <p className="text-[13px] text-subtle">No files were added.</p>}
            </section>
            <Comments task={t} />
          </div>
        );
        const side = (
          <div className="space-y-6">
            <Details className={inline ? 'sm:grid-cols-2 xl:grid-cols-1' : 'grid-cols-2 sm:grid-cols-2'} items={[
              ['Done by', t.assignee?.name], ['Checked by', t.reviewSkipped ? 'Review skipped' : t.checker?.name], ['Due', t.dueDate && <span className={cn(late && 'font-medium text-danger-text')}>{shortDate(t.dueDate, zone)}{late && ', overdue'}</span>], ['Priority', <StatusBadge key="p" status={t.priority} />],
              ['Estimate', t.estimatedMinutes && hours(t.estimatedMinutes)], ['Time spent', t.actualMinutes && hours(t.actualMinutes)], ['Stage', t.stage?.name], ['Workstream', t.workstream],
            ]} />
            {t.labels?.length > 0 && <div className="flex flex-wrap gap-1.5">{t.labels.map((l) => <Pill key={l}>{l}</Pill>)}</div>}
            <Links title="Waits for" tasks={t.waitsOn} /><Links title="Opens next" tasks={t.opensNext} />
            <details><summary className="cursor-pointer font-semibold">History</summary><div className="mt-3"><History events={t.history} /></div></details>
          </div>
        );
        const modals = <>{editing === 'people' && <ReassignModal task={t} open onClose={() => setEditing(null)} />}{editing === 'edit' && <EditTaskModal task={t} open onClose={() => setEditing(null)} timeZone={zone} />}</>;
        if (inline) return <div className="grid gap-6 xl:grid-cols-[1fr_260px]"><div className="min-w-0 space-y-4">{header}{main}</div>{side}{modals}</div>;
        return (
          <>
            <PageHeader back={{ to: `/projects/${t.project.id}`, label: t.project.name }} title={t.title} badge={<StatusBadge status={t.status} />} description={`${t.code} · ${t.project.client?.companyName ?? ''}`} actions={header} />
            <div className="grid items-start gap-4 xl:grid-cols-[1fr_340px]"><SectionCard title="Work">{main}</SectionCard><SectionCard title="Details">{side}</SectionCard></div>
            {modals}
          </>
        );
      }}
    </QueryView>
  );
}

export default function TaskPage() {
  const { id } = useParams();
  return <TaskPanel key={id} id={id} />;
}
