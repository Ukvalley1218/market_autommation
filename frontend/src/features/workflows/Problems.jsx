import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { plural } from '@/utils/format';

/** Errors stop publishing, warnings do not. `onOpen` jumps to the item a problem is about. */
export function Problems({ problems, onOpen }) {
  if (!problems.length) return <p className="flex items-center gap-2 font-medium"><CircleCheck className="size-5 text-success" aria-hidden />No problems found.</p>;
  const errors = problems.filter((p) => p.level === 'error');
  const shown = [...errors, ...problems.filter((p) => p.level !== 'error')].slice(0, 100);
  return (
    <div>
      <p className="font-medium">{errors.length ? `${plural(errors.length, 'error')} to fix` : 'No errors'}{problems.length > errors.length && `, ${plural(problems.length - errors.length, 'warning')}`}</p>
      <ul className="mt-2 max-h-72 divide-y overflow-y-auto text-[13px]">
        {shown.map((p, i) => {
          const Icon = p.level === 'error' ? CircleAlert : TriangleAlert;
          const text = <><Icon className={`mt-0.5 size-4 shrink-0 ${p.level === 'error' ? 'text-danger' : 'text-warning'}`} aria-hidden /><span><span className="sr-only">{p.level === 'error' ? 'Error: ' : 'Warning: '}</span>{p.message}{!onOpen && p.at && <span className="text-subtle"> ({p.at})</span>}</span></>;
          return <li key={i}>{onOpen && p.at ? <button type="button" onClick={() => onOpen(p.at)} className="flex w-full gap-2 rounded px-1 py-2 text-left hover:bg-hover">{text}</button> : <p className="flex gap-2 px-1 py-2">{text}</p>}</li>;
        })}
      </ul>
      {problems.length > shown.length && <p className="pt-2 text-[13px] text-subtle">and {problems.length - shown.length} more</p>}
    </div>
  );
}
