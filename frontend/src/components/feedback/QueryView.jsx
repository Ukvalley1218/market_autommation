import { Skeleton } from '@/components/ui/Display';
import { ErrorState } from './States';

/** Shows loading, failure or the content of a query. */
export function QueryView({ query, skeleton, children }) {
  if (query.isPending) return <div role="status" className="space-y-3"><span className="sr-only">Loading</span>{skeleton ?? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-14 rounded-card" />)}</div>;
  if (query.isError) return <div className="rounded-card border bg-card"><ErrorState error={query.error} onRetry={query.refetch} /></div>;
  return children(query.data, query.meta);
}
