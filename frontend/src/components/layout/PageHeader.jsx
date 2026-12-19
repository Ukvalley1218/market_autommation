import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

/** `back` is { to, label } on pages that sit under a list. */
export function PageHeader({ title, description, actions, back, badge }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && <Link to={back.to} className="mb-1 inline-flex items-center gap-1 rounded text-[13px] text-on-canvas hover:text-ink pointer-coarse:min-h-11"><ChevronLeft className="size-4" aria-hidden />{back.label}</Link>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1 className="font-display text-[26px] leading-9 font-semibold break-words">{title}</h1>{badge}</div>
        {description && <p className="mt-0.5 text-on-canvas">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
