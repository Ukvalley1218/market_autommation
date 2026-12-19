import { formatDistanceToNow } from 'date-fns';

export const number = (n) => new Intl.NumberFormat('en-IN').format(n ?? 0);
export const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
export const ago = (date) => formatDistanceToNow(new Date(date), { addSuffix: true });
export const hours = (minutes) => `${number(Math.round(minutes / 6) / 10)}h`;

const format = (options) => (date, timeZone) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(date));
export const shortDate = format({ day: 'numeric', month: 'short' });
export const longDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dateTime = format({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const meetingTime = format({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Formats a plain YYYY-MM-DD day without shifting it into another zone. */
export const day = (key, options = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${key}T00:00:00Z`));

export function device(userAgent = '') {
  const browser = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Chrome/', 'Chrome'], ['Firefox/', 'Firefox'], ['Safari/', 'Safari']].find(([k]) => userAgent.includes(k))?.[1];
  const system = [['Windows', 'Windows'], ['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Mac OS', 'macOS'], ['Linux', 'Linux']].find(([k]) => userAgent.includes(k))?.[1];
  return browser ? `${browser}${system ? ` on ${system}` : ''}` : 'Unknown device';
}
