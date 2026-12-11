import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../../docs/guide/images');

// Ideas: the organisation's Ideas board and Dispatch's own Ideas as seeded, shot as Jan S. (on the board, not its Admin); Workspace › All ideas as Piotr; a project without Ideas as Maja W., Depot floor's Admin. Nothing is put in, posted or started: the adder and the composer are shot open and left.
export default async function ({ open, area, mark, unmark, settle }) {
  /** A shot of a box given by its corners, for a part no one element bounds. */
  const shot = async (page, name, x0, y0, x1, y1) => {
    await page.screenshot({
      path: `${OUT}/${name}.png`,
      clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    });
    console.log(`  ${name}.png`);
  };
  const tall = { width: 1440, height: 1400 };
  // The briefing's panel is in the page, hidden, with the same words: only what shows is taken.
  const seen = (page, text, options) =>
    page.getByText(text, options).filter({ visible: true }).first();
  const page = await open('jan', tall);
  await page.goto('/projects/IDEA/ideas');
  await settle(page);
  const tabs = page.getByRole('tablist', { name: 'Read as' });
  const newIdea = page.getByRole('button', { name: /^New idea/ });
  const find = page.getByPlaceholder('Find an idea');
  const group = page.getByRole('button', { name: /^Group: / });
  const columns = page.getByRole('button', { name: 'Columns' });
  const firstUpdate = page.getByRole('button', {
    name: 'Post an update on Drivers can work a whole shift without signal',
  });
  await mark(page, [tabs, newIdea, find, group, columns]);
  await area(page, 'ideas-list-overview', [
    page.getByRole('heading', { level: 1 }),
    columns,
    seen(page, 'Depot handover on a tablet, no paper'),
    seen(page, 'The signature pad draws off-centre on the small tablets'),
  ]);
  await unmark(page);

  // Put in an idea: the adder with a title and a why, not sent.
  const adder = page.getByLabel('Put in an idea', { exact: true });
  await adder.fill(
    'Drivers see tomorrow’s first stop before they leave. The depot loads the van in the order of the route.',
  );
  await page.waitForTimeout(300);
  await area(page, 'idea-adder', [adder, seen(page, 'Why:', { exact: true })], 12);
  await adder.fill('');

  // Post an update: the composer open on the first row.
  await firstUpdate.click();
  const composer = page.getByPlaceholder('What changed? Or only a new health.');
  await composer.waitFor();
  await page.waitForTimeout(300);
  await area(page, 'idea-update-composer', [
    page.getByRole('link', { name: 'Drivers can work a whole shift without signal' }),
    composer,
    page.getByRole('button', { name: /^Cancel/ }),
  ]);
  await page.keyboard.press('Escape');

  // Columns.
  await columns.click();
  const panel = page
    .getByRole('heading', { name: 'Columns', exact: true })
    .locator('..')
    .locator('..');
  await page.waitForTimeout(300);
  // The card, which ends above the panel's box; its list scrolls inside.
  const card = page.locator('.wl-menu-panel').filter({ hasText: 'Customer segments' });
  await area(page, 'ideas-list-columns', [(await card.count()) ? card : panel], 8, { alone: true });
  await page.keyboard.press('Escape');

  // Briefing.
  await page.goto('/projects/IDEA/ideas?tab=brief');
  await settle(page);
  await area(page, 'briefing-page', [
    page.getByRole('heading', { name: 'The week in ideas' }),
    // The whole row, its status line included, so the crop ends under it.
    seen(page, 'One stop sheet a driver reads in two seconds').locator(
      'xpath=ancestor::*[self::li or self::article][1]',
    ),
  ]);

  // The idea's page.
  await page.goto('/issues/IDEA-3');
  await settle(page);
  await area(page, 'idea-page', [
    page.getByRole('navigation', { name: 'Breadcrumb' }),
    seen(page, 'Tunnel test passed at the Northgate depot; car parks are next week.').first(),
  ]);
  const delivered = page.getByRole('heading', { name: 'Delivered by' });
  await area(page, 'idea-delivered-by', [
    delivered,
    seen(page, /^The share at the top counts/),
    page.getByRole('button', { name: /^Attach an epic or issue/ }),
  ]);
  await page.context().close();

  // Workspace › Ideas with two places, and a project's own Ideas.
  const piotr = await open('piotr', tall);
  await piotr.goto('/ideas');
  await settle(piotr);
  const heading = await piotr.getByRole('heading', { level: 1 }).boundingBox();
  const reads = await seen(piotr, /^Everyone who reads Dispatch reads them/).boundingBox();
  // The sheet's right edge at 1440 wide; the row's last line, its latest update, sits one line under who reads it.
  await shot(
    piotr,
    'project-ideas-places',
    heading.x - 16,
    heading.y - 16,
    1420,
    reads.y + reads.height * 2 + 32,
  );
  await piotr.goto('/projects/DSP/ideas');
  await settle(piotr);
  await mark(piotr, [
    piotr.getByRole('navigation', { name: 'Project' }).getByRole('link', { name: 'Ideas' }),
    piotr.getByRole('link', { name: 'All ideas', exact: true }),
  ]);
  await area(
    piotr,
    'project-ideas-sidebar',
    [
      piotr.getByRole('navigation').first(),
      // Down to the Workspace rows; Connect your assistant is a button at the top while Piotr has no assistant.
      piotr.getByRole('navigation', { name: 'Workspace' }),
    ],
    8,
  );
  await unmark(piotr);
  await area(piotr, 'project-ideas-list', [
    piotr.getByRole('heading', { level: 1 }),
    piotr.getByRole('button', { name: 'Columns' }),
    seen(piotr, 'Waiting for a place on a horizon'),
  ]);
  await piotr.context().close();

  // The whole page: the header and the stage under it, at the usual window height.
  const maja = await open('maja');
  await maja.goto('/projects/DPF/ideas');
  await settle(maja);
  await seen(maja, 'Depot floor has no Ideas yet').waitFor();
  await maja.getByRole('button', { name: 'Start Ideas for Depot floor' }).waitFor();
  await area(maja, 'project-ideas-start', [maja.getByRole('main')], 0);
  await maja.context().close();
}
