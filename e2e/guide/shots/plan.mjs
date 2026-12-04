// Plan: sprints, the backlog and epics on Dispatch as seeded (Sprint 1 ended, Sprint 2 running, Sprint 3 planned), shot as Piotr, its Admin; dialogs are shot and closed, never confirmed. The release state comes from scripts/demo-seed.mjs (1.0 shipped, 1.1 next with a target, 1.2 with the Billing export epic's issues, 1.3 empty).
export default async function ({ BASE, open, area, mark, unmark, settle }) {
  let page = await open();
  await page.goto('/projects/DSP/releases');
  await settle(page);
  const ship = page.getByRole('button', { name: 'Ship 1.1' });
  const later = page.getByRole('button', { name: 'Plan a later release' });
  await mark(page, [ship, later]);
  await area(page, 'release-releases-page', [
    page.getByRole('heading', { level: 1 }),
    later,
    page.getByText(/^To see where each issue is/),
  ]);
  await page.goto('/projects/DSP/releases/1.1');
  await settle(page);
  await area(page, 'release-release-page', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('heading', { name: 'Issues', exact: true }).locator('..').locator('..'),
  ]);
  await page.goto('/issues/DSP-28');
  await settle(page);
  const details = page.getByRole('heading', { name: 'Details' }).locator('..');
  await page.getByRole('button', { name: /^Release/ }).click();
  const options = page.getByRole('listbox');
  await options.waitFor();
  await area(page, 'release-issue-picker', [details, options], 8);
  await page.keyboard.press('Escape');
  await page.goto('/projects/DSP/releases');
  await settle(page);
  await ship.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'release-ship-dialog', [dialog], 12, { alone: true });
  await page.keyboard.press('Escape');

  await page.context().close();

  // Plan a sprint, and order the backlog: a taller window, so the sprints pane and the epic's card show whole.
  page = await open('piotr', { width: 1440, height: 1500 });
  await page.goto('/projects/DSP/backlog');
  await settle(page);
  const sprints = page.getByRole('heading', { name: 'Sprints', exact: true });
  const more = page.getByRole('button', { name: 'More for Sprint 2' });
  const edit = page.getByRole('button', { name: 'Edit Sprint 3' });
  const plan = page.getByRole('button', { name: 'Plan next sprint' });
  await mark(page, [more, edit, plan]);
  await area(page, 'sprint-sprints-pane', [sprints, plan], 12);
  await unmark(page);
  await plan.click();
  const planDialog = page.getByRole('dialog');
  await planDialog.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'sprint-plan-dialog', [planDialog], 12, { alone: true });
  await page.keyboard.press('Escape');
  await more.click();
  await page.getByRole('menuitem', { name: 'End sprint now' }).click();
  const endDialog = page.getByRole('dialog');
  await endDialog.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'sprint-end-dialog', [endDialog], 12, { alone: true });
  await page.keyboard.press('Escape');
  await endDialog.waitFor({ state: 'hidden' });

  await page.reload();
  await settle(page);
  const views = page.getByRole('group', { name: 'Backlog view' });
  const firstGroup = page.getByRole('button', { name: /^Depot handover DSP-25/ });
  const handle = page.getByRole('button', { name: 'Move DSP-35' });
  await handle.focus();
  await mark(page, [views, firstGroup, handle]);
  await area(page, 'backlog-grouped', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('button', { name: /^New issue/ }),
    page.getByRole('heading', { name: 'Not in a sprint, by epic' }),
    page.getByText('Vehicle capacity in pallets, not only kg'),
  ]);
  await unmark(page);
  await page.keyboard.press('Enter');
  const moveMenu = page.getByRole('menu');
  await moveMenu.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'backlog-move-to', [handle, moveMenu], 12, { alone: true });
  await page.keyboard.press('Escape');

  // Group work into epics.
  await page.goto('/issues/DSP-30');
  await settle(page);
  const inEpic = page.getByRole('heading', { name: 'Issues in this epic' });
  await area(page, 'epics-epic-page', [
    page.getByRole('navigation', { name: 'Breadcrumb' }),
    inEpic,
    page.getByPlaceholder('Add an issue: a new title, or find one by key or words'),
  ]);
  await page.goto('/issues/DSP-32');
  await settle(page);
  const rail = page.getByRole('heading', { name: 'Details' }).locator('..');
  await page.getByRole('button', { name: /^Parent/ }).click();
  const epics = page.getByRole('listbox');
  await epics.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'epics-parent-row', [rail, epics], 8);
  await page.keyboard.press('Escape');
  await page.context().close();
}
