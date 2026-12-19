import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EmptyState, ErrorState } from '@/components/feedback/States';
import { Pagination } from '@/components/tables/DataTable';
import { Skeleton, StatusBadge } from '@/components/ui/Display';
import { DetailDrawer } from '@/components/ui/Overlay';
import { request } from '@/services/api';
import { shortDate } from '@/utils/format';
import { KPI } from './layouts';

function Records({ metric, timeZone }) {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['dashboard', 'records', metric, page], queryFn: () => request(`/dashboard/records/${metric}?page=${page}`), placeholderData: (old, before) => (before?.queryKey[2] === metric ? old : undefined) });
  if (query.isPending) return <div role="status" className="space-y-3 p-5"><span className="sr-only">Loading</span>{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} className="pt-10" />;
  const { data: rows, meta } = query.data;
  if (!rows.length) return <EmptyState title="Nothing here right now" className="pt-16" />;
  return (
    <>
      <ul className="divide-y px-5">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="font-medium">{r.title}</p>{r.subtitle && <p className="text-[13px] text-subtle">{r.subtitle}</p>}</div>
            <div className="shrink-0 text-right"><StatusBadge status={r.status} />{r.date && <p className="mt-1 text-xs text-subtle">{r.status === 'completed' ? 'Done' : 'Due'} {shortDate(r.date, timeZone)}</p>}</div>
          </li>
        ))}
      </ul>
      <Pagination meta={meta} onPage={setPage} />
    </>
  );
}

export function RecordsDrawer({ metric, onClose, timeZone }) {
  return (
    <DetailDrawer open={Boolean(metric)} onOpenChange={(open) => !open && onClose()} title={metric ? KPI[metric].label : ''}>
      {metric && <Records key={metric} metric={metric} timeZone={timeZone} />}
    </DetailDrawer>
  );
}
