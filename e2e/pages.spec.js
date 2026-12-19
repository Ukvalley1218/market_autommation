import { expect, test } from '@playwright/test';
import { admin, demo, noSidewaysScroll, signIn } from './helpers.js';

const PAGES = ['/', '/my-tasks', '/reviews', '/inbox', '/calendar', '/clients', '/projects', '/projects?view=list', '/projects?view=board', '/projects?view=timeline', '/projects/new', '/board', '/tasks', '/roadmap', '/meetings', '/approvals', '/workflows', '/builder', '/library', '/automation', '/automation?tab=runs', '/recurring', '/employees', '/employees?view=cards', '/departments', '/designations', '/pods', '/organization', '/workload', '/availability', '/roles', '/documents', '/notifications', '/communications', '/reports', '/reports/pods', '/reports/overdue', '/simulator', '/quality', '/activity', '/users', '/integrations', '/audit', '/settings', '/settings?tab=holidays', '/settings?tab=system', '/profile'];

/** Opens every page and fails on a script error, a refused or broken request, or sideways scrolling. */
async function walk(page, paths, shots) {
  const problems = [];
  let at;
  page.on('pageerror', (e) => problems.push(`${at}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${at}: ${m.text().slice(0, 300)}`));
  page.on('response', (r) => r.url().includes('/api/') && r.status() >= 400 && problems.push(`${at}: ${r.status()} ${new URL(r.url()).pathname}`));
  for (at of paths) {
    await page.goto(at);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 8000 }).catch(() => problems.push(`${at}: has no heading`));
    await expect(page.locator('main [role=status]', { hasText: 'Loading' })).toHaveCount(0, { timeout: 8000 }).catch(() => problems.push(`${at}: never finishes loading`));
    await page.waitForTimeout(250);
    if (await page.getByText(/could not be loaded|do not have access/).count()) problems.push(`${at}: shows an error`);
    await noSidewaysScroll(page).catch(() => problems.push(`${at}: scrolls sideways`));
    if (shots) await page.screenshot({ path: `${shots}/${at.replace(/\W+/g, '_')}.png` });
  }
  return problems;
}

for (const [name, size] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 360, height: 740 }]]) {
  test(`every page opens without errors on a ${name}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    await signIn(page, admin);
    expect(await walk(page, PAGES, process.env.SHOTS && `${process.env.SHOTS}/${name}`)).toEqual([]);
  });
}

test('each role can open everything in its own menu', async ({ browser }) => {
  test.setTimeout(400_000);
  for (const code of ['fnd1', 'od1', 'pm1', 'hr1', 'gd1']) {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, demo(code));
    const links = await page.getByRole('navigation', { name: 'Main' }).getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
    expect((await walk(page, links)).map((p) => `${code} ${p}`)).toEqual([]);
    await page.context().close();
  }
});
