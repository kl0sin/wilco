// Plan: the release state comes from scripts/demo-seed.mjs (1.0 shipped, 1.1 next with a target, 1.2 with the Billing export epic's issues, 1.3 empty).
export default async function ({ BASE, open, area, mark, settle }) {
  const page = await open();
  await page.goto('/projects/DSP/releases');
  await settle(page);
  const ship = page.getByRole('button', { name: 'Ship 1.1' });
  const later = page.getByRole('button', { name: 'Plan a later release' });
  await mark(page, [ship, later]);
  await area(page, 'release-releases-page', [
    page.getByRole('heading', { level: 1 }),
    later,
    page.getByText(/^Where each issue is shows/),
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
  await area(page, 'release-ship-dialog', [dialog], 12);
  await page.keyboard.press('Escape');
  await page.context().close();
}
