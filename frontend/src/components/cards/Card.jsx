import { useId } from 'react';
import { cn } from '@/utils/cn';

export const Card = ({ className, ...props }) => <div className={cn('rounded-card border bg-card shadow-card', className)} {...props} />;

/** A titled dashboard or settings panel. */
export function SectionCard({ title, description, action, className, bodyClassName, children }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col rounded-card border bg-card shadow-card', className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4.5">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-[15px] font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-subtle">{description}</p>}
        </div>
        {action}
      </div>
      <div className={cn('flex-1 px-5 pt-4 pb-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export const BentoGrid = ({ className, ...props }) => <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12', className)} {...props} />;
