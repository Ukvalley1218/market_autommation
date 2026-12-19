import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/ui/Display';
import { useSend } from '@/hooks/useData';
import { cn } from '@/utils/cn';
import { shortDate } from '@/utils/format';
import { statusOf } from '@/utils/status';

/** Moves a drag can make. Everything else needs a form, so the task is opened instead. */
const MOVES = { 'ready>assigned': 'assign', 'assigned>ready': 'take-back', 'assigned>in_progress': 'start', 'changes_required>in_progress': 'start', 'checker_approved>completed': 'complete' };
const FORMS = { submitted: 'Open the task to submit it with a report.', checker_approved: 'The checker approves from the task.', changes_required: 'The checker asks for changes from the task.', skipped: 'Open the task to skip it with a reason.', deferred: 'Open the task to move it to later.' };

function TaskCard({ task, timeZone, isOverdue }) {
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({ id: task.id, data: task });
  return (
    <li ref={setNodeRef} style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined} className={cn('flex gap-1 rounded-xl border bg-card p-3', isDragging && 'relative z-20 shadow-float')}>
      <div className="min-w-0 flex-1"><Link to={`/tasks/${task.id}`} className="font-medium break-words hover:underline">{task.title}</Link><p className="mt-0.5 truncate text-xs text-subtle">{task.project?.name}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">{['high', 'urgent'].includes(task.priority) && <StatusBadge status={task.priority} />}{task.dueDate && <span className={isOverdue ? 'font-medium text-danger-text' : 'text-subtle'}>{isOverdue ? 'Overdue, ' : 'Due '}{shortDate(task.dueDate, timeZone)}</span>}{task.subtasks && <span className="text-subtle">{task.subtasks.ticked}/{task.subtasks.total} subtasks</span>}</div></div>
      <button type="button" aria-label={`Move ${task.title}`} className="-mr-1.5 grid h-8 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-subtle hover:bg-hover pointer-coarse:h-11 pointer-coarse:w-8" {...listeners} {...attributes}><GripVertical className="size-4" aria-hidden /></button>
    </li>
  );
}
function Column({ status, tasks, timeZone }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const { label, color } = statusOf(status);
  return (
    <section ref={setNodeRef} aria-label={label} className={cn('flex w-72 shrink-0 flex-col rounded-card bg-hover/70 p-2.5', isOver && 'outline-2 outline-primary')}>
      <h3 className="flex items-center gap-2 px-1 pb-2 text-[13px] font-semibold"><span className="size-2 rounded-full" style={{ background: color }} aria-hidden />{label}<span className="font-normal text-subtle">{tasks.length}</span></h3>
      <ul className="min-h-24 space-y-2">{tasks.map((t) => <TaskCard key={t.id} task={t} timeZone={timeZone} isOverdue={new Date(t.dueDate) < new Date() && !['completed', 'skipped', 'deferred'].includes(t.status)} />)}</ul>
    </section>
  );
}

export function Kanban({ tasks, statuses, timeZone }) {
  const { act } = useSend();
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }), useSensor(KeyboardSensor));
  const drop = ({ active, over }) => {
    const { id, status } = active.data.current;
    if (!over || over.id === status) return;
    const action = MOVES[`${status}>${over.id}`];
    if (action) act(`/tasks/${id}/${action}`, {}, { success: `Moved to ${statusOf(over.id).label.toLowerCase()}` });
    else toast.info(FORMS[over.id] ?? `A task cannot go from ${statusOf(status).label.toLowerCase()} to ${statusOf(over.id).label.toLowerCase()}.`);
  };
  return <DndContext sensors={sensors} onDragEnd={drop}><div className="flex gap-3 overflow-x-auto pb-3">{statuses.map((s) => <Column key={s} status={s} timeZone={timeZone} tasks={tasks.filter((t) => t.status === s)} />)}</div></DndContext>;
}
