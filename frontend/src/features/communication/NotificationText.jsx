import { useNavigate } from 'react-router-dom';
import { useSend } from '@/hooks/useData';
import { cn } from '@/utils/cn';
import { ago } from '@/utils/format';

export function NotificationText({ item, label, compact }) {
  return (
    <>
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', item.readAt ? 'bg-transparent' : 'bg-primary')} aria-hidden />
      <span className="min-w-0 flex-1">{!item.readAt && <span className="sr-only">Unread. </span>}<span className={cn('block', !item.readAt && 'font-semibold', compact && 'line-clamp-2 text-[13px]')}>{item.title}</span>{!compact && item.body && <span className="block text-[13px] text-on-canvas">{item.body}</span>}<span className="text-xs text-subtle">{label && `${label} · `}{ago(item.createdAt)}</span></span>
    </>
  );
}
/** Marks a notification read and goes to what it is about. */
export function useOpenNotification() {
  const navigate = useNavigate();
  const { act } = useSend();
  return (n) => { if (!n.readAt) act(`/notifications/${n.id}/read`, { read: true }); if (n.link) navigate(n.link); };
}
