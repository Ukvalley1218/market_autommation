import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Checkbox, FormError, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { cn } from '@/utils/cn';

const split = (text, by) => text.split(by).map((s) => s.trim()).filter(Boolean);
const LIST = { tags: [/,/, ', '], lines: [/\n/, '\n'] };

const toInput = (field, value) => {
  if (LIST[field.type]) return (value ?? []).join(LIST[field.type][1]);
  if (field.type === 'multi') return (value ?? []).map(String);
  if (field.type === 'checkbox') return Boolean(value);
  return value && typeof value === 'object' ? value.id : value ?? '';
};
/** Empty optional values are left out, or sent as `empty` where the API accepts clearing. */
const toValue = (field, value) => {
  if (LIST[field.type]) return split(value, LIST[field.type][0]);
  if (field.type === 'multi') return (field.numeric ? value.map(Number) : value);
  if (field.type === 'checkbox') return value;
  if (value === '') return 'empty' in field ? field.empty : ['text', 'textarea', undefined].includes(field.type) ? '' : undefined;
  return field.type === 'number' ? Number(value) : typeof value === 'string' ? value.trim() : value;
};

function MultiChoice({ field, register, id, describedBy }) {
  const [text, setText] = useState('');
  const shown = field.options.filter((o) => o.label.toLowerCase().includes(text.toLowerCase()));
  return (
    <div className="rounded-control border">
      {field.options.length > 8 && <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={`Find in ${field.label}`} placeholder="Find" className="h-10 w-full border-b bg-transparent px-3 outline-none placeholder:text-subtle" />}
      <div id={id} role="group" aria-label={field.label} aria-describedby={describedBy} className="max-h-48 overflow-y-auto p-2">
        {/* Hidden choices stay in the form so a search never clears them. */}
        {field.options.map((o) => <Checkbox key={o.value} value={o.value} label={o.label} className={shown.includes(o) ? '' : 'hidden'} {...register(field.name)} />)}
        {!field.options.length && <p className="p-1 text-[13px] text-subtle">There is nothing to choose yet.</p>}
      </div>
    </div>
  );
}

function FormField({ field, register, error }) {
  const id = useId();
  const describedBy = [error && `${id}-error`, field.hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  const shared = { id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy };
  const rules = { validate: (v) => !field.required || (Array.isArray(v) ? v.length > 0 : String(v ?? '').trim() !== '') || (typeof field.required === 'string' ? field.required : `${['select', 'multi', 'date'].includes(field.type) ? 'Choose' : 'Enter'} ${field.label.toLowerCase()}.`) };
  if (field.type === 'checkbox') return <div className={field.wide === false ? '' : 'sm:col-span-2'}><Checkbox label={field.label} hint={field.hint} {...register(field.name)} /></div>;
  const wide = field.wide ?? ['textarea', 'lines', 'multi', 'tags'].includes(field.type);
  return (
    <div className={cn('min-w-0', wide && 'sm:col-span-2')}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{field.label}{!field.required && !field.hideOptional && <span className="font-normal text-subtle"> (optional)</span>}</label>
      {field.type === 'select' ? (
        <select className={inputClass} {...shared} {...register(field.name, rules)}><option value="">{field.placeholder ?? 'Choose'}</option>{field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      ) : field.type === 'textarea' || field.type === 'lines' ? (
        <textarea rows={field.rows ?? 4} className={cn(inputClass, 'h-auto py-2.5')} {...shared} {...register(field.name, rules)} />
      ) : field.type === 'multi' ? <MultiChoice field={field} register={(name) => register(name, rules)} id={id} describedBy={describedBy} /> : (
        <input type={{ number: 'number', date: 'date', datetime: 'datetime-local', email: 'email', url: 'url', tel: 'tel', password: 'password', time: 'time' }[field.type] ?? 'text'} min={field.min} max={field.max} step={field.step} autoComplete="off" className={inputClass} {...shared} {...register(field.name, rules)} />
      )}
      {(field.hint || field.type === 'tags' || field.type === 'lines') && <p id={`${id}-hint`} className="mt-1.5 text-xs text-subtle">{field.hint ?? (field.type === 'tags' ? 'Separate with commas.' : 'One per line.')}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-danger-text">{error.message}</p>}
    </div>
  );
}

/**
 * A form described by a list of fields:
 * { name, label, type, options, required, hint, empty, wide, when(values) }.
 * `onSubmit(values)` may reject with the API's error; field messages land beside their fields.
 */
export function DataForm({ fields, values = {}, onSubmit, onCancel, submitLabel = 'Save', danger, children }) {
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({ defaultValues: Object.fromEntries(fields.map((f) => [f.name, toInput(f, values[f.name])])) });
  const current = watch();
  const shown = fields.filter((f) => !f.when || f.when(current));
  const submit = handleSubmit(async (raw) => {
    try {
      await onSubmit(Object.fromEntries(shown.map((f) => [f.name, toValue(f, raw[f.name])]).filter(([, v]) => v !== undefined)));
    } catch (err) {
      const known = (err.details ?? []).filter((d) => shown.some((f) => f.name === d.field));
      if (known.length) known.forEach((d, i) => setError(d.field, { message: d.message }, { shouldFocus: i === 0 }));
      else setError('root', { message: [err.message, ...(err.details ?? []).map((d) => d.message)].filter((m, i, all) => m && all.indexOf(m) === i).join(' ') });
    }
  });
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormError>{errors.root?.message}</FormError>
      <div className="grid gap-4 sm:grid-cols-2">{shown.map((f) => <FormField key={f.name} field={f} register={register} error={errors[f.name]} />)}</div>
      {children}
      <div className="flex justify-end gap-2 pt-1">{onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}<Button type="submit" variant={danger ? 'danger' : 'primary'} busy={isSubmitting}>{submitLabel}</Button></div>
    </form>
  );
}

export function FormModal({ open, onClose, title, description, wide, success, onSubmit, ...form }) {
  const submit = async (values) => { await onSubmit(values); if (success) toast.success(success); onClose(); };
  return <Modal open={open} onOpenChange={(o) => !o && onClose()} title={title} description={description} wide={wide}>{open && <DataForm {...form} onCancel={onClose} onSubmit={submit} />}</Modal>;
}
