import { X } from 'lucide-react';
import { AlertDialog, Dialog, DropdownMenu, Tooltip } from 'radix-ui';
import { FormGuideButton } from '@/components/guide/Guide';
import { cn } from '@/utils/cn';
import { Button } from './Button';

const backdrop = 'fixed inset-0 z-40 animate-fade bg-slate-950/45';
const centred = 'fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 animate-in overflow-y-auto rounded-2xl border bg-card p-6 shadow-float';

function Heading({ title, description }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Dialog.Title className="font-display text-lg font-semibold">{title}</Dialog.Title>
        {description && <Dialog.Description className="mt-1 text-[13px] text-subtle">{description}</Dialog.Description>}
      </div>
      <div className="-mt-1.5 -mr-2 flex shrink-0 items-center"><FormGuideButton /><Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></Dialog.Close></div>
    </div>
  );
}

export function Modal({ open, onOpenChange, title, description, wide, children }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={backdrop} />
        <Dialog.Content className={cn(centred, wide ? 'max-w-3xl' : 'max-w-lg')} {...(description ? {} : { 'aria-describedby': undefined })}>
          <Heading title={title} description={description} />
          <div className="mt-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DetailDrawer({ open, onOpenChange, title, description, children }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={backdrop} />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md animate-drawer flex-col border-l bg-card shadow-float" {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className="border-b p-5"><Heading title={title} description={description} /></div>
          <div className="flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmationDialog({ open, onOpenChange, title, description, confirmLabel, onConfirm, busy, danger }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={backdrop} />
        <AlertDialog.Content className={cn(centred, 'max-w-md')}>
          <AlertDialog.Title className="font-display text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-subtle">{description}</AlertDialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <AlertDialog.Cancel asChild><Button variant="outline">Cancel</Button></AlertDialog.Cancel>
            <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function Menu({ trigger, children, align = 'end', label }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={6} aria-label={label} className="z-50 min-w-52 animate-in rounded-xl border bg-elevated p-1.5 shadow-float">{children}</DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const itemClass = 'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] outline-none data-[highlighted]:bg-hover dark:data-[highlighted]:bg-white/8 pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:text-subtle';
export function MenuItem({ icon: Icon, children, danger, ...props }) {
  return <DropdownMenu.Item className={cn(itemClass, danger && 'text-danger-text [&_svg]:text-danger-text')} {...props}>{Icon && <Icon aria-hidden />}{children}</DropdownMenu.Item>;
}
export const MenuSeparator = () => <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />;
export function MenuChoices({ label, value, onChange, options }) {
  return (
    <DropdownMenu.RadioGroup value={value} onValueChange={onChange}>
      {label && <DropdownMenu.Label className="px-2.5 py-1.5 text-xs text-subtle">{label}</DropdownMenu.Label>}
      {options.map(({ value: v, label: text, icon: Icon }) => (
        <DropdownMenu.RadioItem key={v} value={v} className={cn(itemClass, 'data-[state=checked]:font-semibold')}>
          {Icon && <Icon aria-hidden />}<span className="flex-1">{text}</span>
          <DropdownMenu.ItemIndicator><span className="block size-2 rounded-full bg-primary" /></DropdownMenu.ItemIndicator>
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}

export function Tip({ content, side = 'top', children }) {
  if (!content) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal><Tooltip.Content side={side} sideOffset={8} className="z-50 max-w-64 animate-fade rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-float dark:bg-slate-100 dark:text-slate-900">{content}</Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root>
  );
}
