import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { admin, demo, noSidewaysScroll, signIn } from './helpers.js';

let problems;
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/status of 40[13]/.test(m.text()) && problems.push(m.text()));
});
test.afterEach(() => expect(problems).toEqual([]));

test('returns to the requested page after signing in, and survives a reload', async ({ page }) => {
  await page.goto('/profile');
  await expect(page).toHaveURL(/login/);
  await page.getByLabel('Email').fill(demo('gd1').email);
  await page.getByLabel('Password', { exact: true }).fill(demo('gd1').password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Profile & security' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Profile & security' })).toBeVisible();
  await page.getByRole('button', { name: 'Open account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('figures open the records behind them', async ({ page }) => {
  await signIn(page, demo('fnd1'));
  const card = page.getByRole('button', { name: /Pending tasks/ });
  const count = (await card.innerText()).match(/\d+/)[0];
  await card.click();
  const drawer = page.getByRole('dialog', { name: 'Pending tasks' });
  await expect(drawer.getByText(`of ${count}`)).toBeVisible();
  await drawer.getByRole('button', { name: 'Next page' }).click();
  await expect(drawer.getByText('21–')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('every role gets a working dashboard', async ({ page }) => {
  for (const code of ['fnd1', 'od1', 'pm1', 'hr1', 'gd1', 'po1']) {
    await page.context().clearCookies();
    await signIn(page, demo(code));
    await expect(page.getByRole('heading', { level: 1, name: /^Good/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'User Management' })).toHaveCount(code === 'fnd1' || code === 'od1' ? 1 : 0);
  }
  await page.goto('/users');
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});

test('an invited person activates, and loses access when deactivated', async ({ page, browser }) => {
  test.skip(!admin.password, 'SEED_ADMIN_PASSWORD is not set');
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const name = `E2E ${stamp}`;
  const dir = new URL('../backend/.dev-mail/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  await signIn(page, admin);
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('menuitem', { name: 'Invite a person' }).click();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('Choose at least one role.')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel(/Viewer/).check();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${email}`)).toBeVisible();

  const mail = readFileSync(new URL(readdirSync(dir).find((f) => f.includes(email)), dir), 'utf8');
  const other = await (await browser.newContext()).newPage();
  await other.goto(mail.match(/http\S+/)[0]);
  await other.getByLabel('New password', { exact: true }).fill('Brand-new-pass-1');
  await other.getByLabel('Repeat new password').fill('Brand-new-pass-1');
  await other.getByRole('button', { name: 'Activate account' }).click();
  await other.getByLabel('Password', { exact: true }).fill('Brand-new-pass-1');
  await other.getByRole('button', { name: 'Sign in' }).click();
  // A newcomer is welcomed by the guide. Escape leaves it.
  await expect(other.getByRole('heading', { name: /^Welcome, E2E/ })).toBeVisible();
  await other.keyboard.press('Escape');
  await expect(other.getByRole('heading', { level: 1, name: /^Good/ })).toBeVisible();

  await page.getByLabel('Search by name or email').fill(email);
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Deactivate' }).click();
  await page.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('cell', { name: 'Deactivated' })).toBeVisible();
  await other.getByRole('button', { name: 'Refresh' }).click();
  await expect(other.getByRole('heading', { name: 'Your session ended' })).toBeVisible();
});

test('works by keyboard: skip link, command palette, theme', async ({ page }) => {
  await signIn(page, demo('pm1'));
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search projects, tasks, people, pages').fill('dark');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  // The theme is set before the app draws, so wait for the app itself.
  await expect(page.getByRole('button', { name: 'Open account menu' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
});

test('fits phones, tablets and laptops without sideways scrolling', async ({ page }) => {
  await signIn(page, demo('fnd1'));
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/users', '/profile']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await noSidewaysScroll(page);
    }
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});
