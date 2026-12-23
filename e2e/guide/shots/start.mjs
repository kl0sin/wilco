// Start: the shell with its parts marked, the phone's top line and menu, the account menu, For you, the follow line and the command menu. Nothing is changed but Dispatch's Customer Service (requests.mjs, only if missing), so the sidebar and the command menu show Customer requests.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requests } from './requests.mjs';

const shot = (name) =>
  join(dirname(fileURLToPath(import.meta.url)), `../../../docs/guide/images/${name}.png`);

export default async function ({ BASE, as, open, area, mark, settle }) {
  await requests({ BASE, as });
  // Tall enough that the sidebar's last row, Piotr's, is whole.
  const page = await open('piotr', { width: 1440, height: 860 });
  await page.goto('/projects/DSP/issues');
  await settle(page);
  const side = page.getByRole('complementary', { name: 'Sidebar' });
  await mark(page, [
    side.getByRole('button', { name: 'Search or jump to' }),
    // Piotr has no assistant yet, so Connect is the dark button under the search, not a Workspace row.
    side.getByRole('link', { name: 'Connect your assistant' }),
    side.getByRole('link', { name: /^For you/ }),
    side.getByRole('button', { name: /Dispatch/ }),
    side.getByRole('navigation', { name: 'Project' }),
    side.getByRole('navigation', { name: 'Workspace' }),
    side.getByRole('link', { name: 'Help' }),
    side.getByRole('button', { name: /Piotr/ }),
    page.getByRole('button', { name: /New issue/ }),
    page.getByRole('button', { name: /^Help: / }),
  ]);
  await page.screenshot({ path: shot('start-shell') });
  console.log('  start-shell.png');
  await page.reload();
  await settle(page);

  // The account menu: the theme and Sign out.
  await side.getByRole('button', { name: /Piotr/ }).click();
  const theme = page.locator('.panel').filter({ hasText: 'Theme' });
  await theme.waitFor();
  await area(page, 'start-account-menu', [theme, side.getByRole('button', { name: /Piotr/ })], 12);
  await page.keyboard.press('Escape');

  // The command menu on an issue, empty and then typed: a tall window, so the menu shows all its groups.
  const tall = await open('piotr', { width: 1440, height: 1600 });
  await tall.goto('/issues/DSP-14');
  await settle(tall);
  await tall.keyboard.press('ControlOrMeta+k');
  const menu = tall.getByRole('dialog', { name: 'Search or jump to' });
  await menu.waitFor();
  await tall.waitForTimeout(300);
  // The dialog covers the window; the panel is the part to shoot.
  const panel = [menu.locator('app-command-panel')];
  await area(tall, 'find-menu', panel, 12, { alone: true });
  await tall.keyboard.type('map');
  await menu.getByText('Dark map style for night shifts').waitFor();
  await settle(tall);
  await area(tall, 'find-typed', panel, 12, { alone: true });
  await tall.context().close();

  // The follow line under the title of an issue assigned to Piotr.
  await page.goto('/issues/DSP-10');
  await settle(page);
  await area(
    page,
    'for-you-follow',
    [
      page.getByText(/^Assigned to/),
      page.getByText(/^You (follow it|do not follow it)/).locator('xpath=..'),
    ],
    8,
  );
  await page.context().close();

  // For you, as Maja W., whose first look it is on a fresh seed: the strip of what is coming, then the desk's groups.
  const maja = await open('maja', { width: 1440, height: 1400 });
  await maja.goto('/for-you');
  await settle(maja);
  await maja.getByRole('heading', { name: 'Needs you' }).waitFor();
  // Moved on what you follow is there for one look: a second run on the same database ends with Done lately, or the desk.
  const group = (name) => maja.getByRole('rowgroup', { name }).locator('tr[data-for-you]');
  const moved = group('Moved on what you follow');
  const done = group('Done lately');
  const followed = (await moved.count()) > 0;
  const last = followed
    ? moved.first()
    : (await done.count()) > 0
      ? done.last()
      : maja.locator('.desk .wl-card');
  await area(maja, 'for-you-page', [maja.getByRole('heading', { level: 1 }), last], 16, {
    bottom: followed ? 0 : 16,
  });
  await maja.context().close();

  // The phone: the top line, then the menu opened from it.
  const phone = await open('piotr', { width: 390, height: 844 });
  await phone.goto('/projects/DSP/issues');
  await settle(phone);
  await phone.screenshot({
    path: shot('start-phone'),
    clip: { x: 0, y: 0, width: 390, height: 520 },
  });
  console.log('  start-phone.png');
  await phone.getByRole('button', { name: 'Menu' }).click();
  await phone.getByRole('dialog', { name: 'Sidebar' }).waitFor();
  await phone.waitForTimeout(300);
  await phone.screenshot({ path: shot('start-phone-menu') });
  console.log('  start-phone-menu.png');
  await phone.context().close();
}
