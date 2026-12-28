// Vercel serverless entry: every /api and /health request arrives here (see vercel.json).
// The same Express app that runs in Docker is used; the database is connected on the first request of each instance.
import { waitUntil } from '@vercel/functions';
import { createApp } from '../backend/src/app.js';
import { connectDatabase, databaseReady } from '../backend/src/config/db.js';
import { logger } from '../backend/src/config/logger.js';
import { deliverMessages } from '../backend/src/jobs/jobs.js';
import { drainEvents } from '../backend/src/services/events.js';

const app = createApp();
let connecting;

function ensureDatabase() {
  if (databaseReady()) return Promise.resolve();
  connecting ??= connectDatabase().catch((err) => {
    connecting = undefined;
    throw err;
  });
  return connecting;
}

/** Vercel freezes an instance once it has replied. This keeps it awake until notifications are written and their mail is sent. */
function finishAfterReply(req, res) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  waitUntil(new Promise((done) => { res.once('close', done); })
    .then(drainEvents).then(deliverMessages)
    .catch((err) => logger.error({ err }, 'Work after the reply failed')));
}

export default async function handler(req, res) {
  if (!req.url.startsWith('/health/')) {
    try {
      await ensureDatabase();
    } catch (err) {
      logger.error({ err }, 'Could not reach MongoDB');
      res.statusCode = 503;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: 'The database is not reachable right now.' }));
      return;
    }
  }
  finishAfterReply(req, res);
  return app(req, res);
}
