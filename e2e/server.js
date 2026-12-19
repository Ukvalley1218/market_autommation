/**
 * Starts the API for browser tests on its own database, which is emptied and filled with demonstration data first.
 * The database people work in is never touched.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const uri = process.env.MONGODB_URI ?? '';
if (!new URL(uri).pathname.endsWith('_e2e')) throw new Error('Browser tests need a database whose name ends in _e2e.');
const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const mongoose = createRequire(new URL('../backend/package.json', import.meta.url))('mongoose');
await mongoose.connect(uri);
await mongoose.connection.dropDatabase();
await mongoose.disconnect();
execFileSync(process.execPath, ['src/seed/index.js', '--demo'], { cwd: backend, stdio: 'inherit' });
process.chdir(backend);
await import('../backend/src/server.js');
