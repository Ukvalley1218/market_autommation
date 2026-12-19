import { useState } from 'react';
import { toast } from 'sonner';
import { DataForm } from '@/components/forms/FormModal';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Overlay';
import { useGet, usePeople, useSend } from '@/hooks/useData';
import { PRIORITIES } from '@/utils/status';

const QUIET = ['take_back', 'defer', 'skip', 'complete_external', 'reopen', 'undo_skip', 'request_changes'];
const DONE = { assign: 'Task assigned', take_back: 'Task taken back', start: 'Work started', submit: 'Sent for review', approve: 'Approved', request_changes: 'Sent back with your comments', complete: 'Task completed', complete_external: 'Task completed', skip: 'Task skipped', undo_skip: 'Skip undone', defer: 'Moved to later', bring_back: 'Task brought back', reopen: 'Task reopened' };
const HELP = {
  request_changes: 'Say what to change. The person doing the task sees this.', skip: 'Skipped work counts as cleared, so tasks that wait for it can start.', defer: 'Tasks that wait for this one stay blocked until you bring it back.',
  complete_external: 'This skips the review. Your reason is kept in the history.', reopen: 'The task goes back to the person who did it and is reviewed again.',
};
const draftKey = (id) => `gv-report-${id}`;

/** What reopening a task would affect. */
function Impact({ id }) {
  const { data } = useGet(`/tasks/${id}/dependencies`);
  if (!data?.affectedByReopening.length) return null;
  return <div className="mb-4 rounded-control border border-warning/50 bg-warning/10 p-3 text-[13px]"><p className="font-medium">Work that already started stays as it is. Check these tasks:</p><ul className="mt-1 list-disc pl-5">{data.affectedByReopening.slice(0, 8).map((t) => <li key={t.id}>{t.title}</li>)}</ul></div>;
}

export function TaskActions({ task }) {
  const { run, act, busyPath } = useSend();
  const [open, setOpen] = useState(null);
  const url = (key) => `/tasks/${task.id}/${key.replaceAll('_', '-')}`;
  const action = task.actions.find((a) => a.key === open);
  const unticked = task.checklist && !task.checklist.isDone;
  const click = (a) => (a.needsReason || a.key === 'submit' ? setOpen(a.key) : act(url(a.key), {}, { success: DONE[a.key] }));
  const submit = async (values) => {
    await run(url(open), values);
    if (open === 'submit') localStorage.removeItem(draftKey(task.id));
    toast.success(DONE[open]);
    setOpen(null);
  };
  const minutes = { name: 'actualMinutes', label: 'Time spent in minutes', type: 'number', min: 0 };
  const report = { name: 'report', label: task.requiredReport ? `Report: ${task.requiredReport}` : 'Report', type: 'textarea', rows: 6, required: task.requiredReport ? 'Write the report before you submit.' : false };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {task.actions.toSorted((a, b) => QUIET.includes(a.key) - QUIET.includes(b.key)).map((a) => (
          <Button key={a.key} size="sm" variant={QUIET.includes(a.key) ? 'outline' : 'primary'} busy={busyPath === url(a.key)} disabled={Boolean(busyPath) || (a.key === 'submit' && unticked)} onClick={() => click(a)}>{a.label}</Button>
        ))}
      </div>
      {unticked && task.actions.some((a) => a.key === 'submit') && <p className="mt-2 text-[13px] text-subtle">Tick every subtask to submit: {task.checklist.ticked} of {task.checklist.total} done.</p>}
      <Modal open={Boolean(action)} onOpenChange={(o) => !o && setOpen(null)} title={action?.label ?? ''} description={HELP[open] ?? (open === 'submit' ? `${task.checker?.name ?? 'The checker'} will review your work.` : undefined)}>
        {open === 'reopen' && <Impact id={task.id} />}
        {open === 'submit' ? (
          // The report is kept on this device until it is sent, so a lost connection or closed tab loses nothing.
          <div onChange={(e) => e.target.tagName === 'TEXTAREA' && localStorage.setItem(draftKey(task.id), e.target.value)}>
            <DataForm fields={[report, minutes]} values={{ report: localStorage.getItem(draftKey(task.id)) ?? '' }} onSubmit={submit} onCancel={() => setOpen(null)} submitLabel="Submit" />
          </div>
        ) : action && <DataForm fields={[{ name: 'reason', label: open === 'request_changes' ? 'What needs to change' : 'Reason', type: 'textarea', required: true }]} onSubmit={submit} onCancel={() => setOpen(null)} submitLabel={action.label} danger={open === 'skip'} />}
      </Modal>
    </>
  );
}

export function ReassignModal({ task, open, onClose }) {
  const { options } = usePeople();
  const { run } = useSend();
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Change who does or checks this" description="The earlier owner stays in the history.">
      {open && <DataForm fields={[{ name: 'assignee', label: 'Done by', type: 'select', options, required: true }, { name: 'checker', label: 'Checked by', type: 'select', options, required: true }, { name: 'reason', label: 'Reason', type: 'textarea', rows: 3, required: true }]} values={{ assignee: task.assignee, checker: task.checker }} submitLabel="Change people" onCancel={onClose}
        onSubmit={async (v) => { await run(`/tasks/${task.id}/reassign`, { reason: v.reason, ...(v.assignee !== task.assignee?.id && { assignee: v.assignee }), ...(v.checker !== task.checker?.id && { checker: v.checker }) }); toast.success('People changed'); onClose(); }} />}
    </Modal>
  );
}

export function EditTaskModal({ task, open, onClose, timeZone }) {
  const { run } = useSend();
  const due = task.dueDate && new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(task.dueDate));
  const fields = [{ name: 'title', label: 'Title', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, required: true }, { name: 'dueDate', label: 'Due date', type: 'date', required: true }, { name: 'estimatedMinutes', label: 'Estimate in minutes', type: 'number', min: 0 }, { name: 'labels', label: 'Labels', type: 'tags' }];
  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Edit task">
      {open && <DataForm fields={fields} values={{ ...task, dueDate: due }} submitLabel="Save changes" onCancel={onClose} onSubmit={async ({ dueDate, ...v }) => { await run(`/tasks/${task.id}`, { ...v, ...(dueDate !== due && { dueDate }), version: task.version }, 'PATCH'); toast.success('Task saved'); onClose(); }} />}
    </Modal>
  );
}
