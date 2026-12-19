import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { expect } from '@playwright/test';

const file = new URL('../backend/.env', import.meta.url);
const env = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
export const demo = (code) => ({ email: `${code}@demo.growthvalley.local`, password: env.SEED_DEMO_PASSWORD });
export const admin = { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD };

export async function signIn(page, { email, password }, { tour = false } = {}) {
  // The tour opens once in a new browser and would cover the page under test.
  if (!tour) await page.addInitScript(() => localStorage.setItem('gv-guide-seen', 'yes'));
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Open account menu' })).toBeVisible();
}
export const noSidewaysScroll = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
