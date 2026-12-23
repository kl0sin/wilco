// Plan: sprints, the backlog and epics on Dispatch as seeded (Sprint 1 ended, Sprint 2 running, Sprint 3 planned), shot as Piotr, its Admin; dialogs are shot and closed, never confirmed. The release state comes from scripts/demo-seed.mjs (1.0 shipped, 1.1 next with a target, 1.2 with the Billing export epic's issues, 1.3 empty).
export default async function ({ BASE, as, open, area, mark, unmark, settle }) {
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
    // Sprint 2's card, so the Sprints pane beside the group is not cut at its right edge.
    page.locator('app-sprint-card').filter({ has: more }),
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

  // Follow an epic's branch: the seeded stack hears no GitHub, so the page's one read is answered with invented deliveries for the epic's real children (epic branch design, the prototype's "multi": into main twice, one on its way, one with a branch only, one straight into main).
  const piotr = await as('piotr');
  const { items: epicList } = await piotr('GET', '/api/v1/projects/DSP/epics');
  const driver = epicList.find(
    (one) => one.title === 'Driver app works offline in tunnels and car parks',
  );
  const { items: kids } = await piotr(
    'GET',
    `/api/v1/projects/DSP/issues?epic=${driver.key}&limit=50`,
  );
  page = await open('piotr', { width: 1440, height: 1500 });
  await page.route(`**/api/v1/issues/${driver.key}/epic-branch`, (route) =>
    route.fulfill({ json: epicBranchOf(driver, kids) }),
  );
  await page.goto(`/issues/${driver.key}/branch`);
  await settle(page);
  await area(page, 'epic-branch-page', [
    page.getByRole('navigation', { name: 'Breadcrumb' }),
    page.getByRole('heading', { name: 'Needs action' }),
    page.getByRole('button', { name: 'Commits that name no issue' }),
  ]);
  await page.context().close();
}

const WEB = 'dispatch-team/dispatch-web';
const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const sha = (seed) => seed.padEnd(40, '0');
const actor = (login, name) => ({ login, name });

/** The epic's branch as `GET /issues/:key/epic-branch` answers it, for the epic's children in their order: the first three into the branch (two taken into main by #150 and #158), one pushed straight to it, one on its way, one with a branch only, one straight into main; the rest have no code. */
function epicBranchOf(epic, kids) {
  const pr = (number, extra = {}) => ({
    number,
    state: 'merged',
    url: `https://github.com/${WEB}/pull/${number}`,
    waitingFor: [],
    mergedBy: null,
    ...extra,
  });
  const part = (key, standing, at, extra = {}) => ({
    key,
    standing,
    at,
    pullRequest: null,
    commit: null,
    branchName: null,
    inMain: null,
    ...extra,
  });
  const k = kids.map((kid) => kid.key);
  const plan = [
    (key) =>
      part(key, 'in', hoursAgo(80), {
        pullRequest: pr(141, { mergedBy: actor('maja-w', 'Maja W.') }),
        inMain: 150,
      }),
    (key) =>
      part(key, 'in', hoursAgo(50), {
        pullRequest: pr(143, { mergedBy: actor('jan-s', 'Jan S.') }),
        inMain: 158,
      }),
    (key) =>
      part(key, 'in', hoursAgo(5), {
        pullRequest: pr(161, { mergedBy: actor('piotr-p', 'Piotr') }),
      }),
    (key) =>
      part(key, 'pushed', hoursAgo(20), {
        commit: { sha: sha('a91c3e2'), url: `https://github.com/${WEB}/commit/${sha('a91c3e2')}` },
      }),
    (key) =>
      part(key, 'way', hoursAgo(2), {
        pullRequest: pr(146, { state: 'open', waitingFor: [actor('tom-r', 'Tom R.')] }),
      }),
    (key) =>
      part(key, 'branch', hoursAgo(21), { branchName: `feature/${key.toLowerCase()}-two-edits` }),
    (key) =>
      part(key, 'skipped', hoursAgo(98), {
        pullRequest: pr(139, { mergedBy: actor('olek-b', 'Olek B.') }),
      }),
  ];
  return {
    connected: true,
    epic: {
      key: epic.key,
      title: epic.title,
      color: epic.epicColor ?? 'indigo',
      project: { key: 'DSP', name: 'Dispatch' },
    },
    repositories: [
      {
        repository: WEB,
        branch: `feature/${epic.key.toLowerCase()}-driver-app-offline`,
        found: 'key',
        deleted: false,
        startedAt: hoursAgo(260),
        defaultBranch: 'main',
        intoMain: null,
        merges: [
          {
            number: 158,
            url: `https://github.com/${WEB}/pull/158`,
            mergedAt: hoursAgo(22),
            mergedBy: actor('piotr-p', 'Piotr'),
          },
          {
            number: 150,
            url: `https://github.com/${WEB}/pull/150`,
            mergedAt: hoursAgo(76),
            mergedBy: actor('anna-k', 'Anna K.'),
          },
        ],
        parts: k.slice(0, plan.length).map((key, i) => plan[i](key)),
        loose: [
          {
            sha: sha('c7e41a9'),
            firstLine: 'Fix lint after the merge',
            author: actor('piotr-p', 'Piotr'),
            at: hoursAgo(6),
            url: `https://github.com/${WEB}/commit/${sha('c7e41a9')}`,
            inMain: null,
          },
          {
            sha: sha('3f0b2d1'),
            firstLine: 'Bump the map library to 4.2',
            author: actor('jan-s', 'Jan S.'),
            at: hoursAgo(54),
            url: `https://github.com/${WEB}/commit/${sha('3f0b2d1')}`,
            inMain: 158,
          },
        ],
      },
    ],
    unbranched: [],
    children: kids.map((kid, i) => ({
      key: kid.key,
      title: kid.title,
      done: kid.status.category === 'done',
      named: i < plan.length,
      assignee: kid.assignee,
    })),
  };
}
