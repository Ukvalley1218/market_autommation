import { CloudOff, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';

export function EmptyState({ icon: Icon = Inbox, title, children, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-8 text-center', className)}>
      <span className="mb-3 grid size-11 place-items-center rounded-xl bg-hover text-subtle"><Icon className="size-5" aria-hidden /></span>
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 max-w-xs text-[13px] text-subtle">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'This could not be loaded', className }) {
  return (
    <div role="alert" className={className}>
      <EmptyState icon={CloudOff} title={title} action={onRetry && <Button variant="outline" onClick={onRetry}>Try again</Button>}>{error?.message}</EmptyState>
    </div>
  );
}
