import { expect, test } from '@playwright/test';
import { admin, signIn } from './helpers.js';

const guide = (page) => page.getByRole('dialog').filter({ hasText: /Step \d+ of \d+/ });

/** Goes to the last step. Each popup must be inside the window, have text, and highlight something. */
async function walk(page, shot) {
  const titles = [];
  for (let i = 0; i < 80; i += 1) {
    const card = guide(page);
    await page.waitForTimeout(280);
    const title = await card.getByRole('heading').innerText();
    titles.push(title);
    await expect(card.getByRole('button', { name: /^(Next|Finish)$/ })).toBeFocused();
    const c = await card.boundingBox(), h = await page.locator('[data-guide-highlight]').boundingBox();
    const { width, height } = page.viewportSize();
    expect(c.x >= 0 && c.y >= 0 && c.x + c.width <= width + 1 && c.y + c.height <= height + 1, `popup inside the window at "${title}"`).toBe(true);
    if (!title.startsWith('Welcome')) expect(h.width > 20 && h.height > 10, `highlight at "${title}"`).toBe(true);
    expect((await card.locator('p').nth(1).innerText()).length, `text at "${title}"`).toBeGreaterThan(5);
    if (process.env.SHOTS && i < 4) await page.screenshot({ path: `${process.env.SHOTS}/guide/${shot}-${i}.png` });
    const next = card.getByRole('button', { name: /^(Next|Finish)$/ });
    const done = (await next.innerText()) === 'Finish';
    await next.click();
    if (done) break;
  }
  await expect(guide(page)).toHaveCount(0);
  return titles;
}

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 360, height: 740 }]]) {
  test(`the guide on a ${name}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(viewport);
    await signIn(page, admin, { tour: true });
    await expect(guide(page).getByRole('heading', { name: /^Welcome/ })).toBeVisible();
    expect(await walk(page, `${name}-tour`)).toContain('Main menu');
    await page.reload();
    await page.waitForTimeout(2500);
    await expect(guide(page)).toHaveCount(0); // Only once.

    for (const path of ['/', '/clients', '/settings', '/builder', '/projects/new', '/organization']) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('main [role=status]', { hasText: 'Loading' })).toHaveCount(0);
      await page.getByRole('button', { name: name === 'phone' ? 'Open account menu' : 'Guide', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Explain this page' }).click();
      await expect(guide(page)).toBeVisible();
      const titles = await walk(page, name + path.replaceAll('/', '_'));
      console.log(name, path, titles.join(' | '));
      expect(titles.length).toBeGreaterThan(1);
    }

    // In a form every field is explained, and what was typed stays.
    await page.goto('/clients?new=1');
    const form = page.getByRole('dialog').filter({ hasText: 'Add client' });
    await form.getByLabel('Company name').fill('Kept while reading');
    await form.getByRole('button', { name: 'Guide' }).click();
    const fields = await walk(page, `${name}-form`);
    console.log(name, 'form', fields.join(' | '));
    expect(fields[0]).toBe('Company name');
    await expect(form.getByLabel('Company name')).toHaveValue('Kept while reading');
    await form.getByRole('button', { name: 'Guide' }).click();
    await page.keyboard.press('ArrowRight');
    await expect(guide(page).getByText('Step 2 of')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(guide(page)).toHaveCount(0);
    await expect(form.getByLabel('Company name')).toBeVisible(); // Escape closes only the guide.
  });
}
