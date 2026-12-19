// Vercel serverless entry: every /api and /health request arrives here (see vercel.json).
// The same Express app that runs in Docker is used; the database is connected on the first request of each instance.
import { createApp } from '../backend/src/app.js';
import { connectDatabase, databaseReady } from '../backend/src/config/db.js';
import { logger } from '../backend/src/config/logger.js';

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
  return app(req, res);
}
