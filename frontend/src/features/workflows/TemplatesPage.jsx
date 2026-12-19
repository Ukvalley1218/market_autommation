import { Archive, ArchiveRestore, Copy, Download, FileUp, MoreHorizontal, PencilLine, Plus, Workflow } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Card } from '@/components/cards/Card';
import { EmptyState } from '@/components/feedback/States';
import { QueryView } from '@/components/feedback/QueryView';
import { FormModal } from '@/components/forms/FormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { Pill, StatusBadge } from '@/components/ui/Display';
import { Checkbox, Field, FormError } from '@/components/ui/Field';
import { Menu, MenuItem, Modal } from '@/components/ui/Overlay';
import { useGet, useSend } from '@/hooks/useData';
import { useTitle } from '@/hooks/useTitle';
import { download } from '@/services/api';
import { useCan } from '@/stores/auth';
import { ago, number, plural } from '@/utils/format';
import { Problems } from './Problems';

/** Totals of the approved Growth Valley plan. A file that claims to be it must match them exactly. */
const APPROVED = { stages: 8, workstreams: 70, activities: 2433 };

function ImportModal({ open, onClose }) {
  const navigate = useNavigate();
  const { run, busy } = useSend();
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [isApproved, setApproved] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const close = () => { setFile(null); setReport(null); setError(null); setName(''); setApproved(false); onClose(); };
  const send = async (json, commit, approved = isApproved) => {
    setError(null);
    try {
      const result = await run('/workflow-templates/import', { file: json, commit, ...(commit && { name }), expected: approved ? APPROVED : {} });
      if (!commit) { setReport(result); return; }
      toast.success('Workflow imported as a draft');
      close();
      navigate(`/builder?version=${result.versionId}`);
    } catch (err) { setError([err.message, ...(err.details ?? []).map((d) => d.message)].join(' ')); }
  };
  const read = async (e) => {
    const chosen = e.target.files[0];
    setReport(null); setError(null); setFile(null);
    if (!chosen) return;
    try {
      const json = JSON.parse(await chosen.text());
      setFile(json);
      if (!name) setName(chosen.name.replace(/\.json$/i, ''));
      await send(json, false);
    } catch { setError('This file is not valid JSON.'); }
  };
  return (
    <Modal open={open} onOpenChange={(o) => !o && close()} wide title="Import a workflow" description="Choose a JSON file. It is checked first, and nothing is saved until you import it.">
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <input type="file" accept=".json,application/json" aria-label="Workflow file" onChange={read} className="block w-full rounded-control border p-2" />
        <Checkbox label="This is the approved Growth Valley plan" hint="The file must hold exactly 8 stages, 70 workstreams and 2,433 activities." checked={isApproved} onChange={(e) => { setApproved(e.target.checked); if (file) send(file, false, e.target.checked); }} />
        {report && (
          <div className="space-y-3">
            {report.summary && <><p className="font-medium">{plural(report.summary.stages, 'stage')}, {plural(report.summary.workstreams, 'workstream')}, {plural(report.summary.cards, 'task')} and {plural(report.summary.activities, 'activity', 'activities')} found.</p>
              <ul className="grid gap-x-6 text-[13px] sm:grid-cols-2">{report.summary.perStage.map((s) => <li key={s.key} className="flex justify-between gap-3 border-b py-1.5"><span className="truncate">{s.title}</span><span className="shrink-0 text-subtle tabular-nums">{s.workstreams} / {number(s.activities)}</span></li>)}</ul></>}
            <Problems problems={report.problems} />
          </div>
        )}
        {report?.isValid && <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={close}>Cancel</Button><Button busy={busy} disabled={!report?.isValid || name.trim().length < 2} onClick={() => send(file, true)}>Import as draft</Button></div>
      </div>
    </Modal>
  );
}

export default function TemplatesPage() {
  useTitle('Workflow templates');
  const can = useCan();
  const navigate = useNavigate();
  const query = useGet('/workflow-templates');
  const { run, act } = useSend();
  const [open, setOpen] = useState(null);
  const draft = async (t) => { const r = await act(`/workflow-templates/${t.id}/draft`); if (r) navigate(`/builder?version=${r.versionId}`); };
  return (
    <>
      <PageHeader title="Workflow templates" description="The stages and tasks new projects start from" actions={<>{can('workflows.import') && <Button variant="outline" onClick={() => setOpen({ kind: 'import' })}><FileUp />Import</Button>}{can('workflows.create') && <Button onClick={() => setOpen({ kind: 'new' })}><Plus />New workflow</Button>}</>} />
      <QueryView query={query}>
        {(list) => (list.length ? (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {list.map((t) => {
              const latest = t.versions[0];
              return (
                <Card key={t.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><h2 className="font-display text-lg font-semibold"><Link to={`/builder?version=${latest?.id}`} className="hover:underline">{t.name}</Link></h2>{t.description && <p className="text-[13px] text-subtle">{t.description}</p>}</div>
                    <Menu label={`Actions for ${t.name}`} trigger={<Button variant="ghost" size="icon" aria-label={`Actions for ${t.name}`}><MoreHorizontal /></Button>}>
                      {can('workflows.edit') && <MenuItem icon={PencilLine} onSelect={() => setOpen({ kind: 'edit', t })}>Rename</MenuItem>}
                      {can('workflows.create') && <MenuItem icon={Copy} onSelect={() => setOpen({ kind: 'copy', t })}>Duplicate</MenuItem>}
                      {can('workflows.export') && <MenuItem icon={Download} onSelect={() => download(`/workflow-versions/${latest.id}/export`).catch((e) => toast.error(e.message))}>Export latest version</MenuItem>}
                      {can('workflows.edit') && <MenuItem icon={t.status === 'archived' ? ArchiveRestore : Archive} onSelect={() => act(`/workflow-templates/${t.id}`, { status: t.status === 'archived' ? 'active' : 'archived' }, { method: 'PATCH', success: t.status === 'archived' ? 'Available for new projects again' : 'Archived. Running projects are not affected.' })}>{t.status === 'archived' ? 'Restore' : 'Archive'}</MenuItem>}
                    </Menu>
                  </div>
                  <div className="my-3 flex flex-wrap gap-1.5"><StatusBadge status={t.status} />{t.isDemo && <Pill>Demonstration</Pill>}<Pill>{plural(t.projects, 'project')}</Pill></div>
                  {t.summary && <dl className="grid grid-cols-4 gap-2 text-center">{[['Stages', t.summary.stages], ['Workstreams', t.summary.workstreams], ['Tasks', t.summary.cards], ['Activities', t.summary.activities]].map(([k, v]) => <div key={k} className="rounded-lg bg-hover py-1.5"><dd className="font-semibold tabular-nums">{number(v)}</dd><dt className="text-xs text-subtle">{k}</dt></div>)}</dl>}
                  <ul className="mt-3 divide-y border-t">{t.versions.slice(0, 5).map((v) => <li key={v.id} className="flex items-center gap-3 py-2"><Link to={`/builder?version=${v.id}`} className="font-medium hover:underline">Version {v.number}</Link><StatusBadge status={v.status} /><span className="ml-auto text-[13px] text-subtle">{v.publishedAt ? `Published ${ago(v.publishedAt)}` : `Edited ${ago(v.updatedAt)}`}</span></li>)}</ul>
                  {t.versions.length > 5 && <p className="pt-2 text-[13px] text-subtle">and {t.versions.length - 5} earlier</p>}
                  {can('workflows.edit') && latest?.status === 'published' && <Button variant="outline" size="sm" className="mt-3" onClick={() => draft(t)}>Start a new draft</Button>}
                </Card>
              );
            })}
          </div>
        ) : <Card><EmptyState icon={Workflow} title="No workflows yet">Create one, or import a file.</EmptyState></Card>)}
      </QueryView>
      <ImportModal open={open?.kind === 'import'} onClose={() => setOpen(null)} />
      <FormModal open={['new', 'copy', 'edit'].includes(open?.kind)} onClose={() => setOpen(null)} title={{ new: 'New workflow', copy: 'Duplicate workflow', edit: 'Rename workflow' }[open?.kind] ?? ''} submitLabel={open?.kind === 'edit' ? 'Save' : 'Create draft'}
        values={open?.kind === 'copy' ? { name: `${open.t.name} (copy)` } : open?.t ?? {}} fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 3 }]}
        onSubmit={async (v) => { if (open.kind === 'edit') { await run(`/workflow-templates/${open.t.id}`, v, 'PATCH'); return; } const r = await run('/workflow-templates', { ...v, ...(open.kind === 'copy' && { copyFrom: open.t.versions[0].id }) }); navigate(`/builder?version=${r.versionId}`); }} />
    </>
  );
}
