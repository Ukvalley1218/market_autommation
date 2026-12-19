import { cva } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import { cn } from '@/utils/cn';

const styles = cva('inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0', {
  variants: {
    variant: {
      primary: 'bg-primary text-on-primary hover:bg-primary-hover',
      outline: 'border bg-card text-ink hover:bg-hover',
      ghost: 'text-subtle hover:bg-hover hover:text-ink',
      danger: 'bg-danger-solid text-white hover:opacity-90',
      banner: 'bg-white text-teal-900 hover:bg-teal-50 focus-visible:outline-white',
      bannerQuiet: 'border border-white/35 text-white hover:bg-white/10 focus-visible:outline-white',
    },
    size: { md: 'h-10 px-4 pointer-coarse:h-11', sm: 'h-9 px-3 text-[13px] pointer-coarse:h-11', icon: 'size-10 pointer-coarse:size-11' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

export function Button({ className, variant, size, asChild, busy, disabled, children, type = 'button', ...props }) {
  const classes = cn(styles({ variant, size }), className);
  if (asChild) return <Slot.Root className={classes} {...props}>{children}</Slot.Root>;
  return (
    <button type={type} className={classes} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
