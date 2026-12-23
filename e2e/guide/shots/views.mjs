// Views: the issue list's filters, saving a view, a saved view in the sidebar with its menu, and the board. It saves two views of Dispatch once (Bugs on Issues, Map work on the Board) and changes nothing else but Dispatch's Customer Service (requests.mjs, only if missing), so the board holds a request.
import { requests } from './requests.mjs';

export const VIEWS = [
  { page: 'issues', name: 'Bugs', query: 'type=Bug' },
  { page: 'board', name: 'Map work', query: 'label=map&scope=sprint' },
];

export default async function ({ BASE, as, open, area, mark, unmark, settle }) {
  await requests({ BASE, as });
  const piotr = await as('piotr');
  const saved = await piotr('GET', '/api/v1/projects/DSP/views');
  for (const view of VIEWS)
    if (!saved.some((each) => each.name === view.name))
      await piotr('POST', '/api/v1/projects/DSP/views', view);

  const page = await open('piotr');
  // The filters: Type set to Bug, the Showing line with Save as a view and Clear filters.
  await page.goto('/projects/DSP/issues?type=Bug');
  await settle(page);
  const rows = page.getByRole('main').getByRole('listitem');
  await area(
    page,
    'filter-bar',
    [
      page.getByRole('heading', { level: 1 }),
      page.getByRole('button', { name: 'Clear filters' }),
      rows.nth(2),
    ],
    16,
    { bottom: 0 },
  );
  // A filter's menu, opened.
  await page.getByRole('button', { name: 'Label', exact: true }).click();
  const menu = page.getByRole('menu');
  await menu.waitFor();
  await page.waitForTimeout(200);
  await area(
    page,
    'filter-menu',
    [
      page
        .locator('app-filter-pill')
        .filter({ has: page.getByRole('button', { name: 'Label', exact: true }) }),
      menu,
    ],
    12,
    // Only the pill (its host draws its outline) and its menu: the pills beside it and the rows behind would be cut at the edge.
    { alone: true },
  );
  await page.keyboard.press('Escape');

  // Save as a view: V opens the name field; nothing is saved.
  await page.goto('/projects/DSP/issues?type=Bug&priority=high');
  await settle(page);
  await page.getByRole('heading', { level: 1 }).focus();
  await page.keyboard.press('v');
  const name = page.getByRole('textbox', { name: 'A name for this view' });
  await name.waitFor();
  await name.fill('Urgent bugs');
  await area(page, 'views-save', [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('button', { name: /New issue/ }),
    page.getByRole('button', { name: 'Clear filters' }),
    name,
  ]);
  await page.keyboard.press('Escape');

  // A saved view open, and its options in the sidebar.
  const side = page.getByRole('complementary', { name: 'Sidebar' });
  await side.getByRole('link', { name: 'Bugs' }).click();
  await settle(page);
  // The view's whole list stands behind the menu.
  await page.getByRole('main').getByText('DSP-17', { exact: true }).waitFor();
  await side.getByRole('button', { name: 'Options of the view Bugs' }).click();
  const options = page.getByRole('menu');
  await options.waitFor();
  await page.waitForTimeout(200);
  await area(page, 'views-sidebar', [
    side.getByText('Views', { exact: true }),
    side.getByRole('link', { name: 'Map work' }),
    options,
  ]);
  await page.keyboard.press('Escape');
  await page.context().close();

  // The board, as Anna K., whose last visit the seed stamped: the scope, the changed marks, Next changed, a card's Move button, the Done column folded to its rail (the board's default where not every column fits beside it).
  const anna = await open('anna');
  await anna.goto('/projects/DSP/board');
  await settle(anna);
  const sheet = anna.getByRole('main');
  const handle = anna.getByRole('button', { name: /^Move DSP-\d+$/ }).first();
  // The Move button shows while the card is hovered.
  await handle.locator('xpath=ancestor::li[1]').hover();
  await mark(anna, [
    anna.getByRole('navigation', { name: 'Board scope' }),
    anna.getByRole('button', { name: /Changed since my last visit/ }),
    anna.getByRole('button', { name: /Next changed/ }),
    handle,
    anna.getByRole('button', { name: 'Show the Done column' }),
  ]);
  await area(anna, 'board-overview', [sheet], 0);
  await unmark(anna);
  // A card's Move menu.
  await handle.click();
  const moves = anna.getByRole('menu');
  await moves.waitFor();
  await anna.waitForTimeout(200);
  const card = handle.locator('xpath=ancestor::li[1]');
  await area(anna, 'board-move-menu', [card, moves], 12);
  await anna.keyboard.press('Escape');
  await anna.context().close();
}
