import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Display';
import { cn } from '@/utils/cn';
import { number } from '@/utils/format';

/** Server-driven table. On phones each row becomes a card, labelled by column. `sort` is 'field' or '-field'. */
export function DataTable({ columns, rows, meta, sort, onSort, onPage, loading, empty, label }) {
  const table = useReactTable({ data: rows ?? [], columns, getCoreRowModel: getCoreRowModel(), manualSorting: true, manualPagination: true, getRowId: (r) => r.id });
  if (!loading && !rows?.length) return empty;
  return (
    <div>
      <table className="block w-full text-[13.5px] md:table" aria-label={label} aria-busy={loading}>
        <thead className="sr-only md:not-sr-only md:table-header-group">
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map(({ id, column }) => {
                const { sortable, title } = column.columnDef.meta ?? {};
                const direction = sort === id ? 'ascending' : sort === `-${id}` ? 'descending' : 'none';
                const Arrow = direction === 'descending' ? ArrowDown : ArrowUp;
                return (
                  <th key={id} scope="col" aria-sort={sortable ? direction : undefined} className="border-b px-5 py-2 text-left text-[13px] font-medium text-subtle">
                    {sortable ? <button type="button" onClick={() => onSort(direction === 'ascending' ? `-${id}` : id)} className="inline-flex h-8 items-center gap-1 rounded hover:text-ink">{title}<Arrow className={cn('size-3.5', direction === 'none' && 'opacity-0')} aria-hidden /></button> : title}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody className="block md:table-row-group">
          {loading && !rows
            ? Array.from({ length: 6 }, (_, i) => <tr key={i} className="block border-b md:table-row"><td colSpan={columns.length} className="block px-5 py-4 md:table-cell"><Skeleton className="h-6" /></td></tr>)
            : table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="relative block border-b px-5 py-3 last:border-0 md:table-row md:p-0 md:hover:bg-hover/60">
                {row.getVisibleCells().map((cell, i) => (
                  <td key={cell.id} className={cn('flex items-center gap-3 py-1 md:table-cell md:border-b md:px-5 md:py-3', cell.column.columnDef.meta?.className)}>
                    {(cell.column.columnDef.meta?.mobileLabel ?? i > 0) && cell.column.columnDef.meta?.title && cell.column.id !== 'actions' && <span className="w-24 shrink-0 text-xs text-subtle md:hidden">{cell.column.columnDef.meta.title}</span>}
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      {meta && <Pagination meta={meta} onPage={onPage} />}
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  const first = (meta.page - 1) * meta.pageSize + 1;
  return (
    <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-[13px] text-subtle">
      <p aria-live="polite">{number(first)}–{number(Math.min(meta.total, meta.page * meta.pageSize))} of {number(meta.total)}</p>
      <div className="flex gap-1">
        <Button variant="outline" size="icon" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
        <Button variant="outline" size="icon" disabled={meta.page >= meta.pageCount} onClick={() => onPage(meta.page + 1)} aria-label="Next page"><ChevronRight /></Button>
      </div>
    </div>
  );
}
