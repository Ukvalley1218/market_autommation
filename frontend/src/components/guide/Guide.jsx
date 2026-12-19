import { CircleHelp, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { create } from 'zustand';
import { Button } from '@/components/ui/Button';
import { useUser } from '@/stores/auth';
import { cn } from '@/utils/cn';
import { appSteps, formSteps, pageSteps } from './steps';

const SEEN = 'gv-guide-seen';
const GAP = 14, PAD = 6, EDGE = 12;

const useGuide = create(() => ({ steps: [], index: 0 }));
const go = (index) => useGuide.setState({ index });
const stop = () => useGuide.setState({ steps: [], index: 0 });
const start = (steps) => (steps.length ? useGuide.setState({ steps, index: 0 }) : toast('There is nothing to explain here yet.'));
const firstName = (user) => user?.name.split(' ')[0];

/** Menu entries for the guide. The short wait lets the menu close and hand back the keyboard first. */
export function useGuideActions() {
  const { pathname } = useLocation();
  const name = firstName(useUser());
  const later = (steps) => () => setTimeout(() => start(steps()), 60);
  return [{ label: 'Explain this page', run: later(() => pageSteps(pathname)) }, { label: 'Tour of the app', run: later(() => appSteps(name)) }];
}

/** Explains the fields of the form it sits in. Hidden in dialogs without a form. */
export function FormGuideButton() {
  const ref = useRef(null);
  const [useful, setUseful] = useState(false);
  const dialog = () => ref.current.closest('[role="dialog"]');
  useEffect(() => {
    const box = dialog();
    if (!box) return undefined;
    const check = () => setUseful(box.querySelectorAll('label').length > 1);
    check();
    // A form may appear only once its data has loaded.
    const watch = new MutationObserver(check);
    watch.observe(box, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return <span ref={ref}>{useful && <Button variant="ghost" size="sm" onClick={() => start(formSteps(dialog()))}><CircleHelp />Guide</Button>}</span>;
}

/** Where the highlighted part is, kept inside the window. */
function boxOf(target) {
  if (!target?.isConnected) return null;
  const r = target.getBoundingClientRect();
  const top = Math.max(r.top - PAD, 4), left = Math.max(r.left - PAD, 4);
  return { top, left, width: Math.max(0, Math.min(r.right + PAD, window.innerWidth - 4) - left), height: Math.max(0, Math.min(r.bottom + PAD, window.innerHeight - 4) - top) };
}

/** Beside the highlighted part where there is room, otherwise over its lower edge. */
function placeFor(box, width, height) {
  const W = window.innerWidth, H = window.innerHeight;
  const fit = (v, size, max) => Math.max(EDGE, Math.min(v, max - size - EDGE));
  if (!box) return { top: fit((H - height) / 2, height, H), left: fit((W - width) / 2, width, W) };
  const bottom = box.top + box.height, right = box.left + box.width;
  if (bottom + GAP + height <= H - EDGE) return { top: bottom + GAP, left: fit(box.left, width, W) };
  if (box.top - GAP - height >= EDGE) return { top: box.top - GAP - height, left: fit(box.left, width, W) };
  if (right + GAP + width <= W - EDGE) return { top: fit(box.top, height, H), left: right + GAP };
  if (box.left - GAP - width >= EDGE) return { top: fit(box.top, height, H), left: box.left - GAP - width };
  return { top: H - height - EDGE, left: fit(right - width - GAP, width, W) };
}

function Step({ step, index, count }) {
  const card = useRef(null), next = useRef(null);
  const [view, setView] = useState({ box: null, place: { top: EDGE, left: EDGE } });
  useLayoutEffect(() => {
    const { target } = step;
    const measure = () => {
      if (!card.current) return;
      const box = boxOf(target);
      setView({ box, place: placeFor(box, card.current.offsetWidth, card.current.offsetHeight) });
    };
    if (target?.isConnected) {
      // Tall parts start under the top bar; the rest is centred.
      target.style.scrollMarginTop = '80px';
      target.scrollIntoView({ block: target.offsetHeight > window.innerHeight * 0.6 ? 'start' : 'center', inline: 'nearest', behavior: 'instant' });
      target.style.scrollMarginTop = '';
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    // The page may still change size, for example when a chart finishes drawing.
    const watch = new ResizeObserver(measure);
    for (const el of [document.body, target, card.current]) if (el) watch.observe(el);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); watch.disconnect(); };
  }, [step]);
  const last = index === count - 1;
  const keys = (e) => {
    if (e.key === 'ArrowRight' && !last) go(index + 1);
    if (e.key === 'ArrowLeft' && index > 0) go(index - 1);
  };
  return (
    <>
      <div data-guide-highlight aria-hidden style={view.box ?? { top: '50%', left: '50%', width: 0, height: 0 }}
        className={cn('pointer-events-none fixed z-[60] rounded-xl shadow-[0_0_0_200vmax_rgb(2_6_23/0.62)] outline-accent transition-[top,left,width,height] duration-200', view.box && 'outline-3')} />
      <Dialog.Content ref={card} onKeyDown={keys} onOpenAutoFocus={(e) => { e.preventDefault(); next.current.focus(); }} onInteractOutside={(e) => e.preventDefault()} style={view.place}
        className="fixed z-[61] w-85 max-w-[calc(100vw-1.5rem)] animate-fade rounded-2xl border bg-elevated p-4 shadow-float transition-[top,left] duration-200">
        <div className="flex items-start justify-between gap-2">
          <div aria-live="polite" className="min-w-0">
            <p className="text-xs text-subtle">Step {index + 1} of {count}</p>
            <Dialog.Title className="mt-0.5 font-display text-base font-semibold break-words">{step.title}</Dialog.Title>
            <Dialog.Description className="mt-1">{step.text || step.note}</Dialog.Description>
            {step.text && step.note && <p className="mt-1.5 text-[13px] text-subtle">{step.note}</p>}
          </div>
          <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close guide" className="-mt-1.5 -mr-1.5 shrink-0"><X /></Button></Dialog.Close>
        </div>
        <div aria-hidden className="mt-4 h-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${((index + 1) / count) * 100}%` }} /></div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" size="sm" disabled={index === 0} onClick={() => go(index - 1)}>Back</Button>
          {/* One button for both, so the keyboard stays on it from step to step. */}
          <Button ref={next} size="sm" onClick={() => (last ? stop() : go(index + 1))}>{last ? 'Finish' : 'Next'}</Button>
        </div>
      </Dialog.Content>
    </>
  );
}

/** The guide itself. The tour opens by itself once, the first time someone uses the app in this browser. */
export function Guide() {
  const { steps, index } = useGuide();
  const name = firstName(useUser());
  const { pathname } = useLocation();
  useEffect(() => stop, [pathname]);
  useEffect(() => {
    if (!name || localStorage.getItem(SEEN)) return undefined;
    const timer = setTimeout(() => {
      if (document.querySelector('[role="dialog"]')) return;
      localStorage.setItem(SEEN, 'yes');
      start(appSteps(name));
    }, 1200);
    return () => clearTimeout(timer);
  }, [name]);
  const step = steps[index];
  return (
    <Dialog.Root open={Boolean(step)} onOpenChange={(open) => !open && stop()}>
      <Dialog.Portal>
        {/* Clear, because the highlight does the dimming. It stops clicks on the page behind. */}
        <Dialog.Overlay className="fixed inset-0 z-[60]" />
        {step && <Step step={step} index={index} count={steps.length} />}
      </Dialog.Portal>
    </Dialog.Root>
  );
}
