import { Check } from 'lucide-react';
import { Brand } from '@/components/layout/Sidebar';

const STAGES = ['Client handed over to the PM', 'Research and strategy', 'Creation and setup', 'Quality check', 'Go-live'];

/** Split screen: the form, and an illustration of how a project moves. The illustration is decorative. */
export function AuthLayout({ title, description, children }) {
  return (
    <div className="grid min-h-dvh bg-card lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Brand />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-[28px] leading-9 font-semibold">{title}</h1>
          {description && <p className="mt-2 text-subtle">{description}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
      <div aria-hidden className="relative hidden overflow-hidden bg-teal-900 text-white lg:block">
        <svg className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 800 900">
          {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M-40 ${560 + i * 62} Q 160 ${400 + i * 62} 330 ${560 + i * 56} T 840 ${430 + i * 66}`} fill="none" stroke="#5eead4" strokeOpacity={0.3 - i * 0.04} strokeWidth="1.5" />)}
        </svg>
        <div className="relative flex h-full flex-col justify-center px-12 xl:px-20">
          <p className="max-w-md font-display text-3xl leading-11 font-semibold">From handover to go-live, everyone knows what opens next.</p>
          <ol className="mt-12 max-w-sm">
            {STAGES.map((s, i) => (
              <li key={s} className="relative flex items-center gap-4 pb-5 last:pb-0">
                {i < STAGES.length - 1 && <span className={`absolute top-9 bottom-0 left-[17px] w-0.5 ${i < 2 ? 'bg-teal-300' : 'bg-white/20'}`} />}
                <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${i < 2 ? 'bg-teal-300 text-teal-950' : i === 2 ? 'bg-teal-900 ring-2 ring-teal-300' : 'bg-teal-900 text-white/70 ring-1 ring-white/30'}`}>{i < 2 ? <Check className="size-4" /> : i + 1}</span>
                <span className={`flex-1 rounded-xl border px-4 py-3 ${i === 2 ? 'border-teal-300/60 bg-white/10 font-medium' : 'border-white/12 text-white/80'}`}>{s}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
