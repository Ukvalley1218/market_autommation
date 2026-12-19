import { connectDatabase, disconnectDatabase } from './config/db.js';
import { logger } from './config/logger.js';
import { startJobs } from './jobs/jobs.js';
import './modules/automation/automation.js';
import { drainEvents } from './services/events.js';

// Runs scheduled jobs apart from the API. Start the API with RUN_JOBS=false when using this.
await connectDatabase();
const stop = await startJobs();
logger.info('Worker started');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await stop(); await drainEvents(); await disconnectDatabase(); process.exit(0); });
