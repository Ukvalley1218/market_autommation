import { expect, test } from '@playwright/test';
import { admin, demo, signIn } from './helpers.js';

// Each run adds its own records to the demonstration data, so names carry a stamp.
const stamp = Date.now().toString(36);
const as = async (browser, who) => { const page = await (await browser.newContext()).newPage(); await signIn(page, typeof who === 'string' ? demo(who) : who); return page; };
const pick = async (scope, label, text) => { const box = scope.getByRole('combobox', { name: label }).first(); const value = await box.locator('option', { hasText: text }).first().getAttribute('value'); await box.selectOption(value); };

test('a project goes from client to a finished, reviewed task', async ({ browser }) => {
  test.setTimeout(180_000);
  const name = `E2E launch ${stamp}`;
  // The Operations Director adds the client and hands it over.
  const od = await as(browser, 'od1');
  await od.goto('/clients?new=1');
  const form = od.getByRole('dialog');
  await form.getByLabel('Company name').fill(`E2E Client ${stamp}`);
  await form.getByRole('button', { name: 'Add client' }).click();
  await od.getByLabel('Search clients').fill(stamp);
  await od.getByRole('link', { name: `E2E Client ${stamp}` }).click();
  await od.getByRole('tab', { name: 'Onboarding' }).click();
  await od.getByRole('button', { name: 'Hand over to a project manager' }).click();
  await pick(od.getByRole('dialog'), 'Project manager', 'Ananya');
  // PODS OFF: await pick(od.getByRole('dialog'), 'Pod', 'Pod A');
  await od.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click();
  await expect(od.getByText('Waiting for manager')).toBeVisible();

  // The project manager accepts, then creates the project in ten steps.
  const pm = await as(browser, 'pm1');
  await pm.getByRole('button', { name: /^Notifications/ }).click();
  await pm.getByRole('menuitem', { name: new RegExp(`E2E Client ${stamp}`) }).first().click();
  await pm.getByRole('tab', { name: 'Onboarding' }).click();
  await pm.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(pm.getByText('Acknowledged', { exact: true })).toBeVisible();
  await pm.goto('/projects/new');
  const next = () => pm.getByRole('button', { name: 'Continue' }).click();
  await next();
  await expect(pm.getByText('Choose a client.')).toBeVisible();
  await pick(pm.locator('main'), 'Client', `E2E Client ${stamp}`); await next();
  await pm.getByLabel('Project name').fill(name); await next();
  await pick(pm.locator('main'), 'Workflow', 'Sample'); await next();
  await pm.getByLabel('Paid advertising').uncheck(); await next();
  // PODS OFF: await pick(pm.locator('main'), 'Pod', 'Pod A'); await next();
  await pm.locator('main').getByRole('checkbox').first().check(); await next();
  await next();
  await expect(pm.getByText(/8 stages, \d+ tasks/)).toBeVisible(); await next();
  await expect(pm.getByText('People are matched by position', { exact: false })).toBeVisible(); await next();
  // Anyone missing must be chosen before the project can be made.
  const problems = pm.locator('select.border-danger');
  for (let left = await problems.count(); left > 0; left = await problems.count()) {
    const box = problems.first();
    const others = await box.locator('option:not([value=""])').all();
    for (const o of others) { await box.selectOption(await o.getAttribute('value')); await pm.waitForTimeout(500); if ((await problems.count()) < left) break; }
  }
  await next();
  await pm.getByRole('button', { name: 'Create project' }).click();
  await expect(pm.getByRole('heading', { level: 1, name })).toBeVisible();

  // Only the opening task is ready. It is assigned from the board.
  const title = 'Client handed over to the PM';
  await pm.getByRole('button', { name: new RegExp(title) }).click();
  await pm.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(pm.getByText('Task assigned')).toBeVisible();
  const href = await pm.evaluate(async () => location.pathname);

  const open = async (code, list) => { const page = await as(browser, code); await page.goto(list); await page.getByLabel(/^Search/).last().fill(title).catch(() => {}); await page.locator('tr, li, article', { hasText: name }).getByRole('link', { name: title }).first().click(); return page; };
  const worker = await open('co1', '/my-tasks');
  await worker.getByRole('button', { name: 'Start work' }).click();
  await worker.locator('input[type=file]').first().setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Handover notes') });
  await expect(worker.getByText('Uploaded')).toBeVisible();
  await worker.getByRole('button', { name: 'Submit for review' }).click();
  await worker.getByRole('dialog').getByLabel(/Report/).fill('Everything was handed over.');
  await worker.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await expect(worker.getByText('In review').first()).toBeVisible();

  const checker = await open('po1', '/reviews');
  await checker.getByRole('button', { name: 'Request changes' }).click();
  await checker.getByRole('dialog').getByLabel('What needs to change').fill('Add the phone number.');
  await checker.getByRole('dialog').getByRole('button', { name: 'Request changes' }).click();
  // The worker's open page changes by itself.
  await expect(worker.getByText('Add the phone number.').first()).toBeVisible({ timeout: 15_000 });
  await worker.getByRole('button', { name: 'Start work' }).click();
  await worker.getByRole('button', { name: 'Submit for review' }).click();
  await worker.getByRole('dialog').getByLabel(/Report/).fill('Phone number added.');
  await worker.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await checker.getByRole('button', { name: 'Approve' }).click({ timeout: 15_000 });

  await pm.goto(`${href}?tab=board`);
  await pm.getByRole('button', { name: new RegExp(title) }).click();
  await pm.getByRole('button', { name: 'Mark done', exact: true }).click();
  await expect(pm.getByText('Task completed')).toBeVisible();
  await expect(pm.getByRole('button', { name: /Collect brand assets.*Ready/ })).toBeVisible();
  for (const tab of ['Overview', 'Tasks', 'Roadmap', 'Calendar', 'Team', 'Files', 'Meetings', 'Approvals', 'Activity', 'Settings']) { await pm.getByRole('tab', { name: tab, exact: true }).click(); await expect(pm.getByText('could not be loaded')).toHaveCount(0); }
});

test('an employee is given a position from the employee form', async ({ browser }) => {
  const page = await as(browser, admin);
  const code = `Z${stamp.slice(-6).toUpperCase()}`, name = `E2E Person ${stamp}`;
  await page.goto('/pods');
  await page.getByRole('button', { name: 'Add position' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill('E2E seat'); await form.getByLabel('Code').fill(code);
  await form.getByLabel('Designation').selectOption({ index: 1 }); await form.getByLabel('Department').selectOption({ index: 1 });
  await form.getByRole('button', { name: 'Save position' }).click();
  await expect(form).toHaveCount(0);
  await page.goto('/employees');
  await page.getByRole('button', { name: 'Add employee' }).click();
  await form.getByLabel('Name').fill(name);
  await pick(form, 'Position', code);
  await form.getByRole('button', { name: 'Add employee' }).click();
  await expect(form).toHaveCount(0);
  await page.getByLabel('Search employees').fill(name);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row.getByText('E2E seat')).toBeVisible();
  // Editing keeps the position, and "No position" clears it.
  await row.getByRole('button', { name: `Edit ${name}` }).click();
  await expect(form.getByRole('combobox', { name: 'Position' }).locator('option:checked')).toHaveText(new RegExp(code));
  await form.getByRole('combobox', { name: 'Position' }).selectOption('');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form).toHaveCount(0);
  await expect(row.getByText('None')).toBeVisible();
});

test('a workflow is drafted, checked and published', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await as(browser, admin);
  await page.goto('/workflows');
  await page.getByRole('button', { name: 'Actions for Sample marketing launch (demonstration)' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill(`E2E workflow ${stamp}`);
  await page.getByRole('button', { name: 'Create draft' }).click();
  const tree = page.getByRole('region', { name: 'Structure' });
  await tree.getByRole('button', { name: /^Client intake/ }).click();
  const details = page.getByRole('complementary', { name: 'Details' });
  await details.getByRole('button', { name: 'Add task' }).click();
  await details.getByLabel('Title').fill('E2E extra task');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(details.getByText('“E2E extra task” has no execution role.')).toBeVisible();
  // Publishing a saved draft with errors says what is wrong and lists it.
  await details.getByRole('tab', { name: 'Details', exact: true }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Not published.', { exact: false })).toBeVisible();
  await expect(details.getByText('“E2E extra task” has no execution role.')).toBeVisible();
  await expect(page.getByText('Cannot reach the server', { exact: false })).toHaveCount(0);
  await details.getByRole('button', { name: /has no execution role/ }).click();
  await pick(details, 'Who does it', 'CO ·');
  await pick(details, 'Who checks it', 'PO ·');
  await details.getByLabel('Find a task to wait for').fill('Confirm access');
  await details.getByRole('button', { name: /^Confirm access details/ }).click();
  // Moving with the keyboard: pick up, go up one, drop.
  const row = tree.getByRole('button', { name: 'Move E2E extra task' });
  await row.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(300); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(300); await page.keyboard.press('Space');
  await expect.poll(async () => (await tree.getByRole('listitem').allInnerTexts()).map((t) => t.trim()).findIndex((t) => t.startsWith('E2E extra'))).toBeLessThan((await tree.getByRole('listitem').allInnerTexts()).findIndex((t) => t.startsWith('Confirm access')));
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved').first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published versions cannot change.', { exact: false })).toBeVisible();
  await page.goto('/workflows');
  await page.getByRole('button', { name: `Actions for E2E workflow ${stamp}` }).click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await expect(page.getByText('Archived. Running projects are not affected.')).toBeVisible();
});

test('office work: leave, rules, recurring tasks, roles, settings and reports', async ({ browser }) => {
  test.setTimeout(150_000);
  const gd = await as(browser, 'gd1');
  await gd.goto('/availability?new=1');
  const ask = gd.getByRole('dialog');
  await ask.getByLabel('First day').fill('2027-03-01'); await ask.getByLabel('Last day').fill('2027-03-02'); await ask.getByLabel('Reason').fill(`E2E ${stamp}`);
  await ask.getByRole('button', { name: 'Send request' }).click();
  const request = gd.locator('tr', { hasText: `E2E ${stamp}` });
  await expect(request.getByText('Pending')).toBeVisible();

  const faults = [];
  const page = await as(browser, admin);
  page.on('pageerror', (e) => faults.push(e.message));
  await page.goto('/availability');
  await page.getByRole('tab', { name: 'Handed-over work' }).click();
  await expect(page.getByRole('tab', { name: 'Handed-over work', selected: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Time off' }).click();
  expect(faults).toEqual([]);
  await page.locator('tr', { hasText: `E2E ${stamp}` }).getByRole('button', { name: 'Reject' }).click();
  await expect(page.locator('tr', { hasText: `E2E ${stamp}` }).getByText('Rejected')).toBeVisible();

  await page.goto('/automation');
  await page.getByRole('button', { name: 'Add rule' }).first().click();
  const rule = page.getByRole('dialog');
  await rule.getByLabel('Name').fill(`E2E rule ${stamp}`);
  await rule.getByLabel('Choose what starts it').selectOption('task.overdue');
  await rule.getByRole('button', { name: 'Add condition' }).click();
  await rule.getByLabel('Value').selectOption('urgent');
  await rule.getByLabel('Message').fill('{{task}} is late');
  await rule.getByRole('button', { name: 'Save rule' }).click();
  await expect(page.getByRole('heading', { name: `E2E rule ${stamp}` })).toBeVisible();
  await page.getByRole('button', { name: `Delete E2E rule ${stamp}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: `E2E rule ${stamp}` })).toHaveCount(0);

  await page.goto('/recurring?new=1');
  const again = page.getByRole('dialog');
  await again.getByLabel('Title').fill(`E2E weekly ${stamp}`);
  await pick(again, 'Project', 'Showroom'); await pick(again, 'Who does it', 'Dev Malhotra'); await pick(again, 'Who checks it', 'Isha Kapoor');
  await again.getByLabel('Monday').check(); await again.getByLabel('First date').fill('2027-06-07'); await pick(again, 'Status', 'Paused');
  await again.getByRole('button', { name: 'Add recurring task' }).click();
  await expect(page.getByText(`E2E weekly ${stamp}`)).toBeVisible();

  await page.goto('/library?new=1');
  await page.getByRole('dialog').getByLabel('Title').fill(`E2E library ${stamp}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Add library task' }).click();
  await expect(page.getByText(`E2E library ${stamp}`)).toBeVisible();

  await page.goto('/roles');
  await page.getByRole('button', { name: 'Add role' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill(`E2E role ${stamp}`);
  await pick(page.getByRole('dialog'), 'Start from', /^Viewer/);
  await page.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByRole('heading', { name: `E2E role ${stamp}` })).toBeVisible();
  await page.getByRole('group', { name: 'Clients' }).getByLabel('View').selectOption('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Role saved. It applies at once.')).toBeVisible();
  await page.getByRole('button', { name: 'Turn off' }).click();

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();

  await page.goto('/simulator');
  await pick(page.locator('main'), 'Workflow', 'Sample');
  await page.getByRole('button', { name: 'Simulate' }).click();
  await expect(page.getByText('Load by role and day')).toBeVisible();

  await page.goto('/reports/pods');
  for (const [label, ext] of [['CSV', 'csv'], ['Excel', 'xlsx'], ['PDF', 'pdf']]) {
    await page.getByRole('button', { name: 'Export' }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: label }).click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
  }

  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search projects, tasks, people, pages').fill('Showroom');
  await page.getByRole('option', { name: /Showroom digital launch/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Showroom digital launch' })).toBeVisible();
});

// PODS OFF: remove .skip when pods are enabled.
test.skip('the wizard offers to create a pod when there is none', async ({ browser }) => {
  const page = await as(browser, admin);
  // Looks as if no pod exists until one is created here.
  let made = false;
  await page.route(/\/api\/v1\/pods(\?|$)/, async (route) => {
    if (route.request().method() === 'POST') { made = true; return route.continue(); }
    return made ? route.continue() : route.fulfill({ json: { data: [], meta: { page: 1, pageSize: 100, total: 0 } } });
  });
  await page.goto('/projects/new');
  const main = page.locator('main');
  const next = () => page.getByRole('button', { name: 'Continue' }).click();
  await expect(main.getByRole('combobox', { name: 'Client' }).locator('option').nth(1)).toBeAttached();
  await main.getByRole('combobox', { name: 'Client' }).selectOption({ index: 1 }); await next();
  await page.getByLabel('Project name').fill('E2E no pod'); await next();
  await pick(main, 'Workflow', 'Sample'); await next();
  await next();
  await page.getByRole('button', { name: 'Create a pod' }).click();
  const name = `E2E Pod ${stamp}`;
  await page.getByRole('dialog').getByLabel('Name').fill(name);
  await page.getByRole('dialog').getByRole('button', { name: 'Create pod' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(main.getByRole('combobox', { name: 'Pod' }).locator('option:checked')).toHaveText(name);
  await expect(page.getByText('There is no pod yet')).toBeHidden();
});

test('an invitation that could not be emailed closes the form and says so', async ({ browser }) => {
  const page = await as(browser, admin);
  await page.route(/\/api\/v1\/users$/, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 201, json: { data: { id: '0123456789abcdef01234567', mailError: 'The email was not sent: the mail server did not answer.' } } }) : route.continue()));
  await page.goto('/users');
  await page.getByRole('button', { name: /Invite/ }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('E2E Mail');
  await form.getByLabel('Work email').fill('e2e-mail@example.com');
  await form.getByRole('checkbox').first().check();
  await form.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('The account was created. The email was not sent', { exact: false })).toBeVisible();
  await expect(form).toBeHidden();
});
