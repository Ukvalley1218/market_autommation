import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from '@playwright/test';

// Uses the installed Chrome and the built app. Needs `npm run db` running.
// Tests have their own database, ports and file folder, so they never change the data people work with.
const file = new URL('./backend/.env', import.meta.url);
const local = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
const API = 'http://localhost:4100', WEB = 'http://localhost:5273';
const env = {
  ...local, ...process.env, NODE_ENV: 'development', PORT: '4100', WEB_ORIGIN: WEB,
  MONGODB_URI: process.env.E2E_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/growth_valley?replicaSet=rs0',
  // No real mail, storage or queue is used by a test.
  STORAGE: 'local', STORAGE_DIR: '.data/e2e-files', SMTP_HOST: '', REDIS_URL: '',
};

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 40_000,
  use: { actionTimeout: 12_000, baseURL: WEB, channel: process.env.CI ? undefined : 'chrome', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/server.js', url: `${API}/health/ready`, env, reuseExistingServer: false, timeout: 120_000 },
    { command: 'npm run build -w frontend && npm run preview -w frontend -- --port 5273 --strictPort', url: WEB, env: { API_URL: API }, reuseExistingServer: false, timeout: 240_000 },
  ],
});
