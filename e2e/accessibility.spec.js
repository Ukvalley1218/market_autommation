import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { admin, signIn } from './helpers.js';

const PAGES = ['/', '/clients', '/clients?new=1', '/projects', '/projects/new', '/board', '/tasks', '/roadmap', '/calendar', '/meetings', '/approvals', '/workflows', '/builder', '/library', '/automation', '/recurring', '/employees', '/pods', '/organization', '/workload', '/availability', '/roles', '/documents', '/inbox', '/notifications', '/communications', '/reports', '/reports/pods', '/simulator', '/quality', '/activity', '/users', '/integrations', '/audit', '/settings', '/profile'];

/** Faults inside the FullCalendar library itself, recorded in docs/DEVELOPMENT_PROGRESS.md. Its colours are ours, so those are checked. */
const THEIRS = ['aria-allowed-attr', 'role-img-alt', 'label-content-name-mismatch'];
const inCalendar = (node) => /class="[^"]*\bfc-/.test(node.html);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Automatic WCAG 2.1 A and AA checks. They find common faults, not every fault. */
for (const theme of ['light', 'dark']) {
  test(`pages pass the automatic accessibility checks in ${theme}`, async ({ page }) => {
    test.setTimeout(400_000);
    await signIn(page, admin);
    await page.evaluate((value) => { const ui = JSON.parse(localStorage.getItem('gv-ui') ?? '{"state":{},"version":0}'); ui.state.theme = value; localStorage.setItem('gv-ui', JSON.stringify(ui)); }, theme);
    const found = new Set();
    const note = (path, violations) => { for (const v of violations) for (const n of v.nodes) if (!(inCalendar(n) && THEIRS.includes(v.id))) found.add(`${v.id} ${path}: ${n.html.slice(0, 150)} ${(n.any[0]?.message ?? '').replace(/^.*contrast of/, '')}`.slice(0, 330)); };
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('main [role=status]', { hasText: 'Loading' })).toHaveCount(0);
      await page.waitForTimeout(400);
      if (path === '/') {
        await page.getByRole('button', { name: 'Guide', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Explain this page' }).click();
        await page.waitForTimeout(400);
        note('guide', (await new AxeBuilder({ page }).include('[role=dialog]').withTags(TAGS).analyze()).violations);
        await page.keyboard.press('Escape');
      }
      note(path, (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations);
    }
    expect([...found].sort()).toEqual([]);
  });
}
