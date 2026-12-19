import { CalendarDays, TriangleAlert } from 'lucide-react';
import { AvatarGroup, ProgressBar, StatusBadge } from '@/components/ui/Display';
import { initials, plural, shortDate } from '@/utils/format';

export function ProjectCard({ project: p, timeZone }) {
  return (
    <article className="flex min-w-0 flex-col rounded-[14px] border p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-primary-soft text-[13px] font-semibold text-primary-text">{initials(p.client)}</span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold" title={p.name}>{p.name}</h3>
          <p className="truncate text-[13px] text-subtle">{p.client}</p>
        </div>
        <StatusBadge status={p.health} />
      </div>
      <p className="mt-4 truncate text-[13px]" title={p.stage?.name}>{p.stage ? <><span className="font-medium">Stage {p.stage.order}</span><span className="text-subtle"> · {p.stage.name}</span></> : <span className="text-subtle">Not started</span>}</p>
      <div className="mt-2 flex items-center gap-3">
        <ProgressBar value={p.completion} label={`${p.name} completion`} className="flex-1" />
        <span className="w-9 text-right text-[13px] font-semibold tabular-nums">{p.completion}%</span>
      </div>
      <p className="mt-2 text-xs text-subtle">{p.completed} of {plural(p.total, 'activity', 'activities')} done{p.skipped > 0 && `, ${p.skipped} skipped`}</p>
      <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
        <AvatarGroup names={p.team} />
        <div className="text-right text-xs">
          {p.overdue > 0 && <p className="flex items-center justify-end gap-1 font-medium"><TriangleAlert className="size-3.5 text-danger" aria-hidden />{p.overdue} overdue</p>}
          {p.dueDate && <p className="flex items-center justify-end gap-1 text-subtle"><CalendarDays className="size-3.5" aria-hidden />Due {shortDate(p.dueDate, timeZone)}</p>}
        </div>
      </div>
    </article>
  );
}
