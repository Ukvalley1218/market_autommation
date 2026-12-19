import { Download, Eye, FileText, History, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/feedback/States';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Display';
import { ConfirmationDialog, Modal } from '@/components/ui/Overlay';
import { useGet, useSend } from '@/hooks/useData';
import { request } from '@/services/api';
import { useCan, useUser } from '@/stores/auth';
import { dateTime } from '@/utils/format';
import { FileUploader } from './FileUploader';

export const fileSize = (bytes) => (bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`);

async function save(id) {
  try {
    const { data } = await request(`/attachments/${id}/link`);
    Object.assign(document.createElement('a'), { href: data.url, download: data.name }).click();
  } catch (err) { toast.error(err.message); }
}

function Preview({ id }) {
  const { data, isPending, error } = useGet(`/attachments/${id}/link`, { preview: true }, { staleTime: 0 });
  if (isPending) return <Skeleton className="h-80" />;
  if (error) return <p role="alert" className="text-danger-text">{error.message}</p>;
  if (!data.canPreview) return <EmptyState icon={FileText} title="This type cannot be shown here" action={<Button onClick={() => save(id)}><Download />Download</Button>} />;
  if (data.mime.startsWith('image/')) return <img src={data.url} alt={data.name} className="mx-auto max-h-[65dvh] max-w-full rounded-lg" />;
  if (data.mime.startsWith('video/')) return <video src={data.url} controls className="max-h-[65dvh] w-full rounded-lg"><track kind="captions" /></video>;
  return <iframe src={data.url} title={data.name} className="h-[65dvh] w-full rounded-lg border bg-white" />;
}

function Versions({ id }) {
  const { data = [], isPending } = useGet(`/attachments/${id}/versions`);
  if (isPending) return <Skeleton className="h-24" />;
  return <ul className="divide-y">{data.map((v) => <li key={v.id} className="flex items-center gap-3 py-2.5"><div className="flex-1"><p className="font-medium">Version {v.number}</p><p className="text-[13px] text-subtle">{v.uploadedBy?.name}, {dateTime(v.createdAt)} · {fileSize(v.size)}</p></div><Button variant="ghost" size="icon" aria-label={`Download version ${v.number}`} onClick={() => save(v.id)}><Download /></Button></li>)}</ul>;
}

export function FileList({ files, context, locked }) {
  const can = useCan();
  const user = useUser();
  const { act, busy } = useSend();
  const [open, setOpen] = useState(null);
  const close = () => setOpen(null);
  const file = open?.file;
  return (
    <>
      <ul className="divide-y">
        {files.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <FileText className="size-5 shrink-0 text-subtle" aria-hidden />
            <div className="min-w-40 flex-1"><p className="font-medium break-all">{f.name}{f.number > 1 && <span className="font-normal text-subtle"> · version {f.number}</span>}</p><p className="text-[13px] text-subtle">{[context?.(f), f.folder, f.uploadedBy?.name, fileSize(f.size)].filter(Boolean).join(' · ')}</p></div>
            <div className="flex">
              <Button variant="ghost" size="icon" aria-label={`Preview ${f.name}`} onClick={() => setOpen({ kind: 'preview', file: f })}><Eye /></Button>
              <Button variant="ghost" size="icon" aria-label={`Download ${f.name}`} onClick={() => save(f.id)}><Download /></Button>
              {f.number > 1 && <Button variant="ghost" size="icon" aria-label={`Versions of ${f.name}`} onClick={() => setOpen({ kind: 'versions', file: f })}><History /></Button>}
              {!locked && can('documents.create') && <Button variant="ghost" size="icon" aria-label={`Upload a new version of ${f.name}`} onClick={() => setOpen({ kind: 'replace', file: f })}><Upload /></Button>}
              {!locked && (can('documents.delete') || f.uploadedBy?.id === user.id) && <Button variant="ghost" size="icon" aria-label={`Delete ${f.name}`} onClick={() => setOpen({ kind: 'delete', file: f })}><Trash2 /></Button>}
            </div>
          </li>
        ))}
      </ul>
      <Modal wide={open?.kind === 'preview'} open={Boolean(open) && open.kind !== 'delete'} onOpenChange={(o) => !o && close()} title={file?.name ?? ''}>
        {open?.kind === 'preview' && <Preview id={file.id} />}
        {open?.kind === 'versions' && <Versions id={file.id} />}
        {open?.kind === 'replace' && <FileUploader replaces={file.id} details={{}} onDone={close} />}
      </Modal>
      <ConfirmationDialog open={open?.kind === 'delete'} onOpenChange={(o) => !o && close()} danger busy={busy} title="Delete this file?" description={`“${file?.name}” and its earlier versions will no longer be available to anyone.`} confirmLabel="Delete" onConfirm={async () => { await act(`/attachments/${file.id}`, {}, { method: 'DELETE', success: 'File deleted' }); close(); }} />
    </>
  );
}
