import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// A real MongoDB kept in backend/.data, for machines without one installed. The first run downloads it.
const dbPath = fileURLToPath(new URL('../.data/mongo/', import.meta.url));
await mkdir(dbPath, { recursive: true });
const server = await MongoMemoryReplSet.create({
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ port: 27018, dbPath, storageEngine: 'wiredTiger' }],
});
process.stdout.write('MongoDB ready on 127.0.0.1:27018 (data in backend/.data/mongo)\n');

const keepAlive = setInterval(() => {}, 1 << 30);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.once(signal, async () => { clearInterval(keepAlive); await server.stop({ doCleanup: false }); process.exit(0); });
}
