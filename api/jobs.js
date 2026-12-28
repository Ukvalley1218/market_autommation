// Vercel runs this on the schedule in vercel.json: reminders, summaries, recurring tasks and mail that is due for another try.
// It has no public address. Elsewhere these jobs run inside the API or the worker (see startJobs).
import { handleSchedule } from '@vercel/schedules';
import '../backend/src/modules/automation/automation.js';
import { connectDatabase, databaseReady } from '../backend/src/config/db.js';
import { runAllJobs } from '../backend/src/jobs/jobs.js';

export const POST = handleSchedule(async () => {
  if (!databaseReady()) await connectDatabase();
  await runAllJobs();
});
