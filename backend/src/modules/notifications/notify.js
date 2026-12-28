import { env } from '../../config/env.js';
import { pushToUsers } from '../../services/realtime.js';
import { User } from '../users/user.model.js';
import { CommunicationLog, DEFAULT_EMAIL, DEFAULT_TEMPLATES, Notification, NotificationPreference, NotificationTemplate } from './notification.models.js';

export const fill = (text, values) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => values[k] ?? '');
export async function renderTemplate(organization, key, values) {
  const template = (await NotificationTemplate.findOne({ organization, key }).lean()) ?? DEFAULT_TEMPLATES.find((t) => t.key === key);
  return { subject: fill(template.subject, values), text: fill(template.body, values) };
}

const isDuplicate = (err) => err.code === 11000;
/** Queues a message once. The same dedupeKey is never sent twice. */
export async function queueMessage(message) {
  try { await CommunicationLog.create(message); return true; } catch (err) { if (isDuplicate(err)) return false; throw err; }
}

/** Tells people something once, in the app and by email where they asked for it. `template` replaces the standard email. */
export async function notify({ organization, users, category, title, body, link, dedupeKey, template }) {
  const ids = [...new Set(users.filter(Boolean).map(String))];
  if (!ids.length) return;
  const [people, preferences] = await Promise.all([User.find({ _id: { $in: ids }, organization, status: 'active' }).lean(), NotificationPreference.find({ user: { $in: ids } }).lean()]);
  const reached = [];
  for (const person of people) {
    const preference = preferences.find((p) => p.user.equals(person._id)) ?? { off: [], email: DEFAULT_EMAIL };
    if (!preference.off.includes(category)) {
      try { await Notification.create({ organization, user: person._id, category, title, body, link, dedupeKey }); reached.push(person._id); } catch (err) { if (!isDuplicate(err)) throw err; continue; }
    }
    // Demonstration accounts have no real mailbox.
    if (preference.email.includes(category) && !person.isDemo) {
      const values = { name: person.name, title, body: body ?? '', link: link ? `${env.WEB_ORIGIN}${link}` : env.WEB_ORIGIN, ...template?.values };
      await queueMessage({ organization, channel: 'email', to: person.email, dedupeKey: `${dedupeKey}:${person._id}`, ...(await renderTemplate(organization, template?.key ?? 'notification', values)) });
    }
  }
  pushToUsers(reached, 'notification', { title, body, link });
}

export const usersOf = async (employees) => User.find({ employee: { $in: employees.filter(Boolean) }, status: 'active' }).distinct('_id');
