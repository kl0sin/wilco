import { expect, test, type Page } from '@playwright/test';

// Temporary: pictures and measurements of saved views beside the prototype. Not committed.
const OUT = '/path/to/wilco/.superpowers/sdd/views/shots';
const PROTO = 'http://127.0.0.1:4400/views/index.html';
const run = Date.now().toString(36);
const KEY = `S${run.slice(-6).toUpperCase()}`;

async function api<T>(page: Page, method: string, path: string, data?: object): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    ...(data ? { data } : {}),
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `${method} ${path} ${response.status()}`).toBe(true);
  return (response.status() === 204 ? null : await response.json()) as T;
}

const style = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((node) => {
      const s = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return {
        font: `${s.fontSize}/${s.lineHeight} ${s.fontWeight}`,
        color: s.color,
        padL: s.paddingLeft,
        h: Math.round(box.height),
        bg: s.backgroundColor,
        shadow: s.boxShadow.slice(0, 40),
      };
    });

test('views shots', async ({ page, browser }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await api(page, 'POST', '/projects', { key: KEY, name: 'Dispatch', template: 'software' });
  const project = await api<{ types: { id: string; name: string }[] }>(
    page,
    'GET',
    `/projects/${KEY}`,
  );
  const bug = project.types.find((type) => type.name === 'Bug')?.id;
  for (const [title, labels] of [
    ['Driver app crashes when the route has no stops', ['customer']],
    ['Route sheet prints twice', ['customer']],
    ['Photo upload from the job sheet', ['tablet']],
  ] as const)
    await api(page, 'POST', `/projects/${KEY}/issues`, { title, typeId: bug, labels });
  const names: [string, string, string][] = [
    ['board', 'Customer bugs', 'type=Bug&label=customer'],
    ['issues', 'Tablet work', 'label=tablet'],
    ['backlog', 'Bugs not planned', 'type=Bug'],
    ['board', 'Mine', 'assignee=me'],
    ['issues', 'Urgent and high', 'priority=highest&priority=high'],
    ['board', 'Night shift handovers', 'label=night'],
    ['issues', 'Depot floor', 'label=depot'],
    ['backlog', 'Returns waiting', 'label=returns'],
  ];
  const made: { id: string; name: string; query: string }[] = [];
  for (const [pg, name, query] of names)
    made.push(await api(page, 'POST', `/projects/${KEY}/views`, { page: pg, name, query }));
  const board = await api<{
    project: { key: string };
    fields: { id: string; role: string | null; options: { id: string }[] }[];
  }>(page, 'GET', '/ideas');
  const area = board.fields.find((f) => f.role === 'area')!;
  const sales = await api<{ id: string; query: string }>(
    page,
    'POST',
    `/projects/${board.project.key}/views`,
    {
      page: 'ideas',
      name: `Sales ${run}`,
      query: `f-${area.id}=${area.options[0]!.id}`,
    },
  );
  const link = (view: { id: string; query: string }, path: string) =>
    `${path}?${view.query}&view=${view.id}`;
  const shoot = async (p: Page, name: string) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/app-${name}.png` });
  };
  const proto = async (
    w: number,
    q: string,
    theme: 'light' | 'dark',
    name: string,
    act?: (p: Page) => Promise<void>,
  ) => {
    const p = await browser.newPage({ viewport: { width: w, height: w > 900 ? 900 : 844 } });
    await p.goto(`${PROTO}${q}${theme === 'dark' ? '&theme=dark' : ''}`);
    if (act) await act(p);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/proto-${name}.png` });
    return p;
  };
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(link(made[0]!, `/projects/${KEY}/board`));
    await expect(page.getByRole('heading', { level: 1, name: 'Customer bugs' })).toBeVisible();
    await shoot(page, `board-view-1440-${theme}`);
    await page.goto(link(made[5]!, `/projects/${KEY}/board`));
    await expect(
      page.getByRole('heading', { level: 1, name: 'Night shift handovers' }),
    ).toBeVisible();
    await shoot(page, `eight-folded-sixth-open-${theme}`);
    await page.getByRole('button', { name: 'More views' }).click();
    await shoot(page, `eight-unfolded-${theme}`);
    await page.goto(link(made[2]!, `/projects/${KEY}/backlog`));
    await expect(page.getByRole('heading', { level: 1, name: 'Bugs not planned' })).toBeVisible();
    await shoot(page, `backlog-view-1440-${theme}`);
    await page.goto(link(sales, '/ideas'));
    await expect(page.getByRole('heading', { level: 1, name: `Sales ${run}` })).toBeVisible();
    await shoot(page, `ideas-org-view-1440-${theme}`);
    await page.goto(
      `/ideas?f-${area.id}=${area.options[0]!.id}&f-${area.id}=${area.options[1]!.id}&view=${sales.id}`,
    );
    await expect(page.getByText(`Sales ${run} changed`)).toBeVisible();
    await shoot(page, `ideas-org-view-changed-1440-${theme}`);
    await proto(1440, '?take=1&many=1&page=board&view=tablet', theme, `eight-${theme}`);
    await proto(
      1440,
      '?take=1&page=backlog&view=bugs-not-planned',
      theme,
      `backlog-view-1440-${theme}`,
    );
    const pp = await proto(
      1440,
      '?take=1&proj=ORG&page=ideas&view=sales',
      theme,
      `org-sales-1440-${theme}`,
    );
    if (theme === 'light') {
      console.log('PROTO row', JSON.stringify(await style(pp, '.vnav.nest .vrow a.vw')));
      console.log('PROTO held', JSON.stringify(await style(pp, '.nav a.held')));
      console.log('PROTO crumb', JSON.stringify(await style(pp, '.vcrumb')));
      console.log('APP row', JSON.stringify(await style(page, 'nav.views.nest a.wl-nav-link')));
      console.log(
        'APP held',
        JSON.stringify(await style(page, 'nav[aria-label="Workspace"] > a.wl-nav-link')),
      );
      console.log('APP crumb', JSON.stringify(await style(page, '.title-crumb')));
    }
    await pp.close();
  }
  // The icon-folded sidebar with a view open.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(link(made[0]!, `/projects/${KEY}/board`));
  await page.getByRole('button', { name: 'Fold the sidebar to icons' }).click();
  await shoot(page, 'icon-folded');
  await page.getByRole('button', { name: 'Unfold the sidebar' }).click();
  // 390, light and dark: the drawer with eight views and the sixth open; the toast after Save.
  for (const theme of ['light', 'dark'] as const) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      colorScheme: theme,
    });
    const phone = await ctx.newPage();
    await phone.goto('/sign-in');
    await phone.getByLabel('Email', { exact: true }).fill('anna@example.com');
    await phone.getByLabel('Name', { exact: true }).fill('Anna K.');
    await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(phone.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await phone.goto(link(made[5]!, `/projects/${KEY}/board`));
    await expect(
      phone.getByRole('heading', { level: 1, name: 'Night shift handovers' }),
    ).toBeVisible();
    await shoot(phone, `board-view-390-${theme}`);
    await phone.getByRole('button', { name: 'Menu' }).click();
    await shoot(phone, `drawer-390-${theme}`);
    await phone.keyboard.press('Escape');
    await phone.goto(link(sales, '/ideas'));
    await expect(phone.getByRole('heading', { level: 1, name: `Sales ${run}` })).toBeVisible();
    await shoot(phone, `ideas-org-view-390-${theme}`);
    await phone.goto(`/projects/${KEY}/backlog?label=customer`);
    await phone.getByRole('button', { name: 'Save as a view' }).click();
    await phone
      .getByRole('textbox', { name: 'A name for this view' })
      .fill('Customer work from the depot floor');
    await shoot(phone, `naming-390-${theme}`);
    await phone.getByRole('textbox', { name: 'A name for this view' }).press('Enter');
    await expect(
      phone.getByRole('heading', { level: 1, name: 'Customer work from the depot floor' }),
    ).toBeVisible();
    const toast = phone.getByRole('status').filter({ hasText: 'Saved Customer work' });
    await expect(toast).toBeVisible();
    console.log(
      'TOAST 390 height',
      theme,
      JSON.stringify(
        await phone
          .locator('app-toast, .wl-toast, [role="status"]')
          .filter({ hasText: 'Saved Customer work' })
          .first()
          .boundingBox(),
      ),
    );
    await shoot(phone, `toast-390-${theme}`);
    // Removing the view that is open.
    await phone.getByRole('button', { name: 'Menu' }).click();
    await phone
      .getByRole('button', { name: 'Options of the view Customer work from the depot floor' })
      .click();
    await phone.getByRole('menuitem', { name: 'Remove for everyone' }).click();
    await expect(phone.getByRole('heading', { level: 1, name: 'Backlog' })).toBeVisible();
    console.log(
      'FOCUS after remove',
      theme,
      await phone.evaluate(
        () =>
          document.activeElement?.tagName +
          ' ' +
          (document.activeElement?.textContent ?? '').slice(0, 30),
      ),
    );
    await shoot(phone, `removed-open-390-${theme}`);
    await proto(390, '?take=1&many=1&view=tablet', theme, `eight-390-${theme}`, (p) =>
      p.locator('[data-f="menu"]').click(),
    );
    await ctx.close();
  }
  await api(page, 'DELETE', `/projects/${board.project.key}/views/${sales.id}?version=1`);
});
