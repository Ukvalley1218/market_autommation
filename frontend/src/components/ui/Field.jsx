import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/utils/cn';

export const inputClass = 'h-11 w-full rounded-control border border-control bg-card px-3 text-ink placeholder:text-subtle transition-colors duration-150 hover:border-subtle focus-visible:border-primary aria-invalid:border-danger';

/** Label, control, hint and error, joined for screen readers. Pass `register(...)` from React Hook Form straight through. */
export function Field({ label, hint, error, type = 'text', className, aside, ...props }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input id={id} type={isPassword && shown ? 'text' : type} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={cn(inputClass, isPassword && 'pr-12')} {...props} />
        {isPassword && (
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-control text-subtle hover:text-ink">
            {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-subtle">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger-text">{error.message}</p>}
    </div>
  );
}

export function FormError({ children }) {
  return children ? <p role="alert" className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2.5 text-[13px] text-danger-text">{children}</p> : null;
}

export function Checkbox({ label, hint, className, ...props }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 py-1 text-[13px] pointer-coarse:min-h-11 pointer-coarse:items-center', className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" {...props} />
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-xs text-subtle">{hint}</span>}</span>
    </label>
  );
}
