import { FIELD_HELP, PAGE_HELP, SECTION_HELP } from './help';

const seen = (el) => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const words = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? '';

export const pageHelp = (pathname) => PAGE_HELP[pathname] ?? PAGE_HELP[`/${pathname.split('/')[1]}/`] ?? '';

function howTo(control) {
  if (control.getAttribute('role') === 'group') return 'Tick one or more.';
  if (control.type === 'checkbox') return 'Tick to turn this on.';
  if (control.tagName === 'SELECT') return 'Pick one from the list.';
  if (control.type === 'date') return 'Pick a date.';
  if (control.type === 'datetime-local') return 'Pick a date and time.';
  return control.type === 'number' ? 'Type a number.' : 'Type here.';
}

/** One step for each labelled field under `root`. */
function fieldSteps(root) {
  return [...root.querySelectorAll('label')].flatMap((label) => {
    const control = label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input, select, textarea');
    if (!control || !root.contains(control) || !seen(label) || label.closest('table, [role="group"]')) return [];
    let target = label;
    while (!target.contains(control)) target = target.parentElement;
    // A label around its control holds the hint too; the emphasised words are the name.
    const full = words(label.htmlFor ? label : label.querySelector('.font-medium') ?? label);
    const title = full.replace(/\s*\(optional\)$/, '');
    const described = (control.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id.endsWith('-hint')).map((id) => words(document.getElementById(id))).join(' ');
    const text = [FIELD_HELP[title.replace(/^Report: .*/, 'Report')], described || words(label.querySelector('.text-xs'))].filter(Boolean).join(' ');
    return [{ target, title, text, note: `${full.endsWith('(optional)') ? 'Optional. ' : ''}${howTo(control)}` }];
  });
}

/** Leaves out parts that are hidden or repeated, and puts the rest in reading order. */
function ordered(steps) {
  const known = new Set();
  return steps.filter((s) => seen(s.target) && !known.has(s.target) && known.add(s.target))
    .sort((a, b) => (a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

export const formSteps = (root) => ordered(fieldSteps(root));

/** Reads the page that is open and explains the parts it finds there. */
export function pageSteps(pathname, root = document.getElementById('main')) {
  if (!root) return [];
  const heading = root.querySelector('h1');
  const top = heading?.parentElement.parentElement;
  const actions = top?.nextElementSibling;
  const one = (selector, title, text, pick = (el) => el) => { const el = root.querySelector(selector); return el ? [{ target: pick(el), title, text }] : []; };
  const panels = [...root.querySelectorAll('section[aria-labelledby], section[aria-label], [role="region"][aria-label], aside[aria-label]')].flatMap((target) => {
    const title = target.getAttribute('aria-label') ?? words(document.getElementById(target.getAttribute('aria-labelledby')));
    const text = SECTION_HELP[title] ?? words(target.querySelector('h2 + p'));
    return text ? [{ target, title, text }] : [];
  });
  return ordered([
    ...(heading ? [{ target: top, title: words(heading), text: pageHelp(pathname) || 'You are here.' }] : []),
    ...(actions?.querySelector('button, a') && !actions.querySelector('section, table') ? [{ target: actions, title: 'Actions', text: 'What you can do on this page. You only see actions your role allows.' }] : []),
    ...one('[role="tablist"]', 'Tabs', 'Each tab shows another part of this page.'),
    ...one('[role="group"][aria-label="View"]', 'Views', 'Show the same records in another way.'),
    ...one('input[type="search"]', 'Search and filters', 'Type to search, or use the filters to see fewer records.', (el) => (actions?.contains(el) ? actions : el.parentElement.parentElement)),
    ...one('[data-guide="numbers"]', 'Key numbers', 'The state of your work at a glance. Select a number to see the records it counts.'),
    ...one('table', 'The list', 'One row for each record. Where a column title is a button, it changes the order.'),
    ...panels,
    ...fieldSteps(root),
  ]);
}

/** The parts that are on every page. */
export function appSteps(name) {
  const parts = [
    ['nav[aria-label="Main"]', 'Main menu', 'All pages you may open, in groups. Select a group title to fold it away.'],
    ['header [aria-label="Open navigation"]', 'Main menu', 'Opens the list of all pages you may open.'],
    ['header [data-guide="search"]', 'Search', 'Finds projects, tasks, people and pages. Ctrl K opens it from anywhere.'],
    ['header [aria-label="Create"]', 'Create', 'Starts something new, such as a project or a meeting, from any page.'],
    ['header [aria-label^="Notifications"]', 'Notifications', 'News about your work. A number shows how many are unread.'],
    ['header [aria-label="Guide"]', 'Guide', 'Explains the page you are on. Forms have their own Guide button that explains every field.'],
    ['header [aria-label="Change theme"]', 'Theme', 'Light, dark, or the same as your device.'],
    ['header [aria-label="Open account menu"]', 'Your account', 'Your profile, password and sign out. On a phone, the guide is in here too.'],
  ];
  return [
    { title: `Welcome, ${name}`, text: 'This short tour shows where things are. Press Escape to leave it at any time.' },
    ...parts.map(([selector, title, text]) => ({ target: document.querySelector(selector), title, text })).filter((s) => seen(s.target)),
  ];
}
