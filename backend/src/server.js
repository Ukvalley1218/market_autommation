import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startJobs } from './jobs/jobs.js';
import { identify } from './middleware/auth.js';
import { Project } from './modules/projects/project.model.js';
import { accessFor } from './services/access.js';
import { drainEvents } from './services/events.js';
import { canSendMail } from './services/mailer.js';
import { startRealtime } from './services/realtime.js';

try {
  await connectDatabase();
} catch (err) {
  logger.fatal({ err }, 'Could not reach MongoDB. For a local database run: npm run db');
  process.exit(1);
}

const server = createApp().listen(env.PORT, (err) => {
  if (err) { logger.fatal({ err }, 'Could not start'); process.exit(1); }
  logger.info(`API listening on http://localhost:${env.PORT}`);
  if (!canSendMail()) logger.warn('No email will be sent: SMTP_HOST is blank. Invitation and reset links are saved in backend/.dev-mail.');
});

const stopRealtime = startRealtime(server, {
  verify: async (token) => { const identity = await identify(token); return { ...identity, isLive: () => identify(token, { ignoreExpiry: true }).then(() => true, () => false) }; },
  projectsFor: async ({ user, permissions }) => Project.distinct('_id', (await accessFor({ user, scope: permissions['projects.view'] })).project),
});
const stopJobs = env.RUN_JOBS === 'true' ? await startJobs() : async () => {};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    stopRealtime();
    server.close(async () => { await stopJobs(); await drainEvents(); await disconnectDatabase(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
