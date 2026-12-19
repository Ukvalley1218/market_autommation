import { CircleAlert, CircleCheck, FolderUp, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/Display';
import { uploadFile } from '@/services/api';
import { cn } from '@/utils/cn';

/** Reads dropped folders too, keeping their paths. */
async function readDrop(items) {
  const files = [];
  const walk = async (entry, folder) => {
    if (entry.isFile) { files.push({ file: await new Promise((ok, no) => { entry.file(ok, no); }), folder }); return; }
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((ok, no) => { reader.readEntries(ok, no); });
      if (!batch.length) return;
      for (const child of batch) await walk(child, [folder, entry.name].filter(Boolean).join('/'));
    }
  };
  for (const entry of [...items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)) await walk(entry, '');
  return files;
}

/** Drop area with progress for every file. `details` says what the files belong to; `replaces` uploads a new version. */
export function FileUploader({ details, replaces, onDone, compact }) {
  const client = useQueryClient();
  const input = useRef(null), folderInput = useRef(null);
  const [over, setOver] = useState(false);
  const [queue, setQueue] = useState([]);
  const start = async (files) => {
    const jobs = files.map((f) => ({ ...f, id: crypto.randomUUID(), progress: 0, state: 'waiting' }));
    if (!jobs.length) return;
    setQueue((q) => [...q.filter((j) => j.state !== 'done'), ...jobs]);
    const set = (id, values) => setQueue((q) => q.map((j) => (j.id === id ? { ...j, ...values } : j)));
    const pending = [...jobs];
    const worker = async () => {
      for (let job = pending.shift(); job; job = pending.shift()) {
        set(job.id, { state: 'sending' });
        try { await uploadFile(job.file, { ...details, ...(job.folder && { folder: job.folder }), ...(replaces && { replaces }) }, (progress) => set(job.id, { progress })); set(job.id, { state: 'done', progress: 100 }); } catch (err) { set(job.id, { state: 'failed', error: err.message }); }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    client.invalidateQueries();
    onDone?.();
  };
  const pick = (e) => { start([...e.target.files].map((file) => ({ file, folder: file.webkitRelativePath.split('/').slice(0, -1).join('/') }))); e.target.value = ''; };
  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={async (e) => { e.preventDefault(); setOver(false); start(await readDrop(e.dataTransfer.items)); }}
        className={cn('flex flex-wrap items-center justify-center gap-3 rounded-[14px] border border-dashed border-control text-[13px] text-subtle transition-colors', compact ? 'p-3' : 'p-6', over && 'border-primary bg-primary-soft text-primary-text')}>
        <span>Drop files here, or</span>
        <Button variant="outline" size="sm" onClick={() => input.current.click()}><Upload />Choose files</Button>
        {!replaces && !compact && <Button variant="outline" size="sm" onClick={() => folderInput.current.click()}><FolderUp />Choose folder</Button>}
        <input ref={input} type="file" multiple={!replaces} className="hidden" onChange={pick} aria-label="Choose files" />
        <input ref={folderInput} type="file" multiple webkitdirectory="" className="hidden" onChange={pick} aria-label="Choose folder" />
      </div>
      {queue.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {queue.map((j) => (
            <li key={j.id} className="flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1 truncate">{j.file.name}</span>
              {j.state === 'done' ? <span className="flex items-center gap-1"><CircleCheck className="size-4 text-success" aria-hidden />Uploaded</span> : j.state === 'failed' ? <span className="flex items-center gap-1 text-danger-text"><CircleAlert className="size-4 shrink-0" aria-hidden />{j.error}</span> : <ProgressBar value={j.progress} label={`Uploading ${j.file.name}`} className="w-28" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
