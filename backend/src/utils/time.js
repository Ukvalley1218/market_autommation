const DAY = 86_400_000;
const formatters = new Map();

function dayFormatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  }
  return formatters.get(timeZone);
}

/** Calendar day in the organisation's zone, as YYYY-MM-DD. */
export const dayKey = (date, timeZone) => dayFormatter(timeZone).format(date);

function offsetMs(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(instant).map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(instant / 1000) * 1000;
}

/** The instant at which a YYYY-MM-DD day begins in a zone. */
export function startOfDay(key, timeZone) {
  const utc = Date.parse(`${key}T00:00:00Z`);
  const guess = utc - offsetMs(utc, timeZone);
  return new Date(utc - offsetMs(guess, timeZone));
}

export const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();

/** `calendar` is { workingDays: [0-6], holidays: Set of YYYY-MM-DD }. */
export const isWorkingDay = (key, { workingDays, holidays }) => workingDays.includes(weekday(key)) && !holidays?.has(key);

/** Walks to the next (or earlier) working day; gives up after ten years so a bad calendar cannot hang. */
function walk(key, step, calendar) {
  for (let i = 0; i < 3660; i += 1) {
    if (isWorkingDay(key, calendar)) return key;
    key = addDays(key, step);
  }
  throw new Error('The calendar has no working days.');
}

/** The next `count` working days, starting with `fromKey` itself when it is one. */
export function workingDaysFrom(fromKey, count, calendar) {
  const days = [];
  for (let key = fromKey; days.length < count; key = addDays(days.at(-1), 1)) days.push(walk(key, 1, calendar));
  return days;
}

/** Moves by whole working days. Day 0 is `fromKey`, or the first working day after it. */
export function shiftWorkingDays(fromKey, count, calendar) {
  let key = walk(fromKey, count < 0 ? -1 : 1, calendar);
  for (let left = Math.abs(count); left > 0; left -= 1) key = walk(addDays(key, Math.sign(count)), Math.sign(count), calendar);
  return key;
}

/** An instant at a given hour of a day in a zone. */
export const atHour = (key, hour, timeZone) => new Date(startOfDay(key, timeZone).getTime() + hour * 3_600_000);
