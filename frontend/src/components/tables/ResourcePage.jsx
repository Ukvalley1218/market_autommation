import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/cards/Card';
import { EmptyState, ErrorState } from '@/components/feedback/States';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { FilterSelect, SearchInput } from '@/components/ui/Controls';
import { ConfirmationDialog } from '@/components/ui/Overlay';
import { useGet, useListParams, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { useCan } from '@/stores/auth';
import { DataTable } from './DataTable';

/** A column: what to show for a row, and whether the server can sort by it. */
export const col = (id, title, render, sortable) => ({ id, meta: { title, sortable }, cell: ({ row }) => render(row.original) });
export const linkCell = (to, title, subtitle) => <div className="min-w-0"><Link to={to} className="font-medium hover:text-primary-text hover:underline">{title}</Link>{subtitle && <p className="text-[13px] text-subtle">{subtitle}</p>}</div>;

/** List, filters, create, edit and delete for one kind of record, all described by props. `fields` may be a function of the record being edited. */
export function ResourcePage({ title, description, path, noun, columns, fields, filters = [], fixed = {}, defaultSort, can: rights = {}, toForm = (r) => r, toBody = (v) => v, actions, rowActions, headerExtra, empty, embedded, wide, canEditRow = () => true, children }) {
  useTitle(title);
  const can = useCan();
  const [params, setParams] = useListParams(defaultSort ? { sort: defaultSort } : {});
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { run, act, busy } = useSend();
  const known = Object.fromEntries(['search', 'sort', 'page', ...filters.map((f) => f.name)].filter((k) => params[k]).map((k) => [k, params[k]]));
  const query = useGet(path, { ...known, ...fixed });
  const isFiltered = Boolean(params.search || filters.some((f) => params[f.name]));
  const mayCreate = fields && can(rights.create), mayEdit = fields && can(rights.edit), mayDelete = rights.remove && can(rights.remove);
  const createButton = mayCreate && <Button onClick={() => setEditing({})}><Plus />Add {noun}</Button>;
  const withActions = mayEdit || mayDelete || rowActions ? [...columns.map((c, i) => (i ? c : { ...c, meta: { ...c.meta, className: 'pr-24 md:pr-5' } })), { ...col('actions', '', (r) => (
    <div className="flex justify-end gap-1">
      {rowActions?.(r)}
      {mayEdit && canEditRow(r) && <Button variant="ghost" size="icon" aria-label={`Edit ${r.name ?? r.title ?? r.companyName ?? r.code ?? noun}`} onClick={() => setEditing(r)}><Pencil /></Button>}
      {mayDelete && <Button variant="ghost" size="icon" aria-label={`Delete ${r.name ?? r.title ?? noun}`} onClick={() => setDeleting(r)}><Trash2 /></Button>}
    </div>
  )), meta: { title: '', className: 'absolute top-2 right-2 md:static' } }] : columns;
  // A link with ?new=1 opens the form, for quick-create.
  const form = editing ?? (params.new && mayCreate ? {} : null);
  const close = () => { setEditing(null); if (params.new) setParams({ new: '' }); };
  const save = (values) => (form.id ? run(`${path}/${form.id}`, { ...toBody(values, form), version: form.version }, 'PATCH') : run(path, { ...toBody(values, form), ...fixed }));
  return (
    <>
      {embedded ? (actions || createButton) && <div className="mb-4 flex justify-end gap-2">{actions}{createButton}</div> : <PageHeader title={title} description={description} actions={<>{actions}{createButton}</>} />}
      {headerExtra}
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:px-5">
          <SearchInput value={params.search} onChange={(search) => setParams({ search })} label={`Search ${title.toLowerCase()}`} />
          {filters.map((f) => <FilterSelect key={f.name} label={f.label} all={f.all} value={params[f.name]} onChange={(v) => setParams({ [f.name]: v })} options={f.options} />)}
          {isFiltered && <Button variant="ghost" size="sm" onClick={() => setParams(Object.fromEntries(['search', ...filters.map((f) => f.name)].map((k) => [k, ''])))}>Clear</Button>}
        </div>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <DataTable label={title} columns={withActions} rows={query.data} meta={query.meta} loading={query.isPending} sort={params.sort} onSort={(sort) => setParams({ sort })} onPage={(page) => setParams({ page })}
            empty={isFiltered ? <EmptyState title="Nothing matches these filters">Change or clear the filters to see more.</EmptyState> : empty ?? <EmptyState title={`No ${noun}s yet`} action={createButton}>{mayCreate ? `Add the first ${noun} to get started.` : 'They appear here once someone adds them.'}</EmptyState>} />
        )}
      </Card>
      {children}
      <FormModal open={Boolean(form)} onClose={close} wide={wide} title={form?.id ? `Edit ${noun}` : `Add ${noun}`} fields={(typeof fields === 'function' ? fields(form ?? {}) : fields) ?? []} values={toForm(form ?? {})} onSubmit={save} success="Saved" submitLabel={form?.id ? 'Save changes' : `Add ${noun}`} />
      <ConfirmationDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} danger busy={busy} title={`Delete this ${noun}?`} description={`“${deleting?.name ?? deleting?.title}” will be removed. This cannot be undone.`} confirmLabel="Delete"
        onConfirm={async () => { await act(`${path}/${deleting.id}`, {}, { method: 'DELETE', success: 'Deleted' }); setDeleting(null); }} />
    </>
  );
}
