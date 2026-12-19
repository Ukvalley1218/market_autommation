import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

/** A validated form that puts server field errors beside their fields, and anything else in errors.root. */
export function useApiForm(schema, defaultValues, { fieldMap = {} } = {}) {
  const form = useForm({ resolver: zodResolver(schema), defaultValues });
  const submit = (action) => form.handleSubmit(async (values) => {
    try {
      await action(values);
    } catch (err) {
      const known = (err.details ?? []).map((d) => ({ ...d, name: fieldMap[d.field] ?? d.field })).filter((d) => d.name in defaultValues);
      if (known.length) known.forEach((d, i) => form.setError(d.name, { message: d.message }, { shouldFocus: i === 0 }));
      else form.setError('root', { message: err.message });
    }
  });
  return { ...form, submit, errors: form.formState.errors, busy: form.formState.isSubmitting };
}
