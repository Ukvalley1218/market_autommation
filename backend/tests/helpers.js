import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { drainEvents } from '../src/services/events.js';
import { seedDemo } from '../src/seed/demo.js';
import { seedOrganization } from '../src/seed/organization.js';

export const PASSWORD = 'Correct-horse-9';
export const app = createApp();
export const appHeader = { 'x-requested-with': 'growth-valley' };
export const address = (code) => `${code}@demo.growthvalley.local`;

export function useSeededDatabase() {
  const state = {};
  let mongo;
  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await connectDatabase(mongo.getUri('test'));
    Object.assign(state, await seedOrganization());
    await seedDemo(state, PASSWORD);
  });
  afterAll(async () => { await drainEvents(); await disconnectDatabase(); await mongo?.stop(); });
  return state;
}

export async function signIn(code, password = PASSWORD) {
  const res = await request(app).post('/api/v1/auth/login').send({ email: code.includes('@') ? code : address(code), password });
  if (res.status !== 200) throw new Error(`Sign-in failed: ${JSON.stringify(res.body)}`);
  const token = res.body.data.accessToken;
  const call = (method) => (path) => request(app)[method](`/api/v1${path}`).set('authorization', `Bearer ${token}`);
  return { token, cookie: res.headers['set-cookie'][0].split(';')[0], setCookie: res.headers['set-cookie'][0], get: call('get'), post: call('post'), patch: call('patch'), put: call('put'), delete: call('delete') };
}
