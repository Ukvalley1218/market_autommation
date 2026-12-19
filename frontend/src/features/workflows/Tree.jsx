import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronRight, GripVertical } from 'lucide-react';
import { useMemo } from 'react';
import { cn } from '@/utils/cn';

function Row({ row, isOpen, isSelected, onToggle, onSelect, locked }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: row.key, data: row, disabled: locked });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, paddingLeft: row.depth * 14 }} className={cn('flex items-center', isDragging && 'relative z-10 opacity-70')}>
      {row.count > 0 ? <button type="button" aria-label={`${isOpen ? 'Close' : 'Open'} ${row.title}`} aria-expanded={isOpen} onClick={() => onToggle(row.key)} className="grid size-7 shrink-0 place-items-center rounded text-subtle hover:bg-hover pointer-coarse:size-10"><ChevronRight className={cn('size-4 transition-transform', isOpen && 'rotate-90')} /></button> : <span className="w-7 shrink-0" />}
      <button type="button" aria-pressed={isSelected} onClick={() => onSelect(row)} className={cn('flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-[13.5px] pointer-coarse:min-h-11', row.type === 'stage' && 'font-semibold', row.type === 'stream' && 'font-medium', isSelected ? 'bg-primary-soft text-primary-text' : 'hover:bg-hover')}>
        <span className="min-w-0 flex-1 truncate">{row.title || 'Untitled'}</span>{row.count > 0 && <span className="text-xs font-normal text-subtle tabular-nums">{row.count}</span>}
      </button>
      {!locked && <button type="button" aria-label={`Move ${row.title}`} {...attributes} {...listeners} className="grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded text-subtle hover:bg-hover pointer-coarse:size-10"><GripVertical className="size-4" /></button>}
    </li>
  );
}

/** Stages, workstreams, tasks and subtasks. Only open branches are drawn, so thousands of tasks stay quick. */
export function Tree({ definition, open, selected, onToggle, onSelect, onMove, locked }) {
  const rows = useMemo(() => {
    const list = [];
    const children = Map.groupBy(definition.nodes, (n) => n.parentKey ?? `w:${n.workstreamKey}`);
    const walk = (key, depth) => {
      for (const n of (children.get(key) ?? []).toSorted((a, b) => a.order - b.order)) {
        list.push({ type: 'node', key: n.key, title: n.title, depth, count: children.get(n.key)?.length ?? 0 });
        if (open.has(n.key)) walk(n.key, depth + 1);
      }
    };
    for (const s of definition.stages) {
      list.push({ type: 'stage', key: s.key, title: s.title, depth: 0, count: s.workstreams.length });
      if (!open.has(s.key)) continue;
      for (const w of s.workstreams) {
        list.push({ type: 'stream', key: w.key, title: w.title, depth: 1, count: children.get(`w:${w.key}`)?.length ?? 0 });
        if (open.has(w.key)) walk(`w:${w.key}`, 2);
      }
    }
    return list;
  }, [definition, open]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const drop = ({ active, over }) => over && onMove(active.data.current, over.data.current);
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}>
      <SortableContext items={rows.map((r) => r.key)} strategy={verticalListSortingStrategy}>
        <ul aria-label="Stages, workstreams and tasks">{rows.map((r) => <Row key={r.key} row={r} isOpen={open.has(r.key)} isSelected={selected?.key === r.key} onToggle={onToggle} onSelect={onSelect} locked={locked} />)}</ul>
      </SortableContext>
    </DndContext>
  );
}
