import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import {
  addCustomer,
  finishIssue,
  raiseRequest,
  serviceOn,
  signInCustomer,
  teamReply,
} from '../customers.js';
import { stampNow } from '../stamp.js';

const PICTURE = new URL('../fixtures/attachments/pad-after-fix.png', import.meta.url);
const SHEET = new URL('../fixtures/attachments/handover-sheet-riverside.pdf', import.meta.url);

// The support portal (Customer Service web plan, Tasks 3 and 4): Anna gives a stamped company a project of her own, a customer of it signs in and sees the product by the name customers see, and Anna views the portal as that company.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `P${tail}`;
const root = fileURLToPath(new URL('../..', import.meta.url));

/** Moves a request's Done and its tell 8 days back, through the owner role, so its week to answer is over: the one thing the API never writes. Its messages keep their times (history rows cannot change), so the wait from before Done, which the Done answered, is cleared with it: otherwise the last message would read as written after Done. */
function weekOver(key: string): void {
  const issue = `(select i.id from issue i join project p on p.id = i.project_id where p.key || '-' || i.number = '${key}')`;
  execFileSync(
    'docker',
    [
      'compose',
      // The shared db container's project, and the run's own database (scripts/e2e.sh names both).
      '-p',
      'wilco',
      'exec',
      '-T',
      'db',
      'psql',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'wilco_migrator',
      '-d',
      process.env['WILCO_E2E_DB'] ??
        (process.env['WILCO_E2E_SLOT']
          ? `wilco_e2e_${process.env['WILCO_E2E_SLOT']}`
          : 'wilco_e2e'),
      '-c',
      `update issue set resolved_at = resolved_at - interval '8 days' where id = ${issue};
       update service_request set told_at = told_at - interval '8 days', waiting_since = null where issue_id = ${issue};`,
    ],
    { cwd: root, stdio: 'pipe' },
  );
}
const PUBLIC = `Route planner ${tail}`;
const COMPANY = `Northwind Logistics ${tail}`;
const LENA = { name: `Lena P. ${run}`, email: `lena.${run}@northwind.example` };

/** Moves the tab to `path` inside the open app, as its back button would: the same document, so whatever the app keeps in memory stays. */
async function sameDocument(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

/** A request's picture shows as a loaded thumbnail and opens in the viewer, a dialog on the portal's address; Escape closes it and focus goes back to the thumbnail. */
async function pictureOpens(page: Page, name: string): Promise<void> {
  const tile = page.getByRole('button', {
    name: new RegExp(`^Open ${name.replace('.', '\\.')}, image`),
  });
  await expect
    .poll(() => tile.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await tile.click();
  const viewer = page.getByRole('dialog', { name: `${name}, image` });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('img.one')).toHaveAttribute('src', /^\/api\/v1\/portal\/files\//);
  await expect
    .poll(() => viewer.locator('img.one').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(viewer.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(tile).toBeFocused();
}

/** The tab shows the team's own sign-in page, not the portal's. */
async function onTeamSignIn(page: Page): Promise<void> {
  await expect(page).toHaveURL((url) => url.pathname === '/sign-in');
}

async function signInAnna(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('a customer sees the company’s products and requests, and the team views it as them', async ({
  page,
  browser,
}) => {
  await signInAnna(page);
  const made = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Dispatch', template: 'software' },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(made.ok()).toBe(true);
  await serviceOn(page, KEY, {
    publicName: PUBLIC,
    info: 'Route planning and the driver app for your vans.',
    supportHours: 'Mon to Fri, 8:00 to 18:00 CET',
    contact: 'Vans stopped on the road? Call the duty line, 22 555 01 20.',
  });
  const { companyId } = await addCustomer(page, {
    company: COMPANY,
    name: LENA.name,
    email: LENA.email,
    projects: [KEY],
  });

  const customer = await browser.newContext();
  try {
    const lena = await customer.newPage();
    // Nothing of the team's is reached from the portal: not its files' addresses.
    const teamFiles: string[] = [];
    lena.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/v1/attachments'))
        teamFiles.push(request.url());
    });
    await signInCustomer(lena, LENA.email, LENA.name);
    // One product: its own page, by the name customers see, never its key. Lena is her company's only person.
    await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
    await expect(lena.getByRole('heading', { level: 2, name: 'Your requests' })).toBeVisible();
    await expect(lena.getByText(/^Only you and .+ see these requests\.$/)).toBeVisible();
    await expect(lena.getByText('No requests yet.')).toBeVisible();
    await expect(lena.getByRole('link', { name: 'New request' })).toBeVisible();
    await expect(lena.getByRole('link', { name: '22 555 01 20' })).toHaveAttribute(
      'href',
      'tel:225550120',
    );
    await expect(lena.locator('body')).not.toContainText(KEY);
    await expect(lena.locator('body')).not.toContainText('Dispatch');
    await checkAccessibility(lena, 'the portal’s start');
    await lena.setViewportSize({ width: 390, height: 844 });
    expect(await lena.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(lena, 'the portal’s start at 390');

    // A customer who opens the team's app, an old bookmark of it or an unknown portal address is sent to the portal's start.
    await lena.goto('/');
    await expect(lena).toHaveURL(/\/support$/);
    await lena.setViewportSize({ width: 1440, height: 900 });
    for (const address of [`/projects/${KEY}/old/bookmark`, '/support/nope']) {
      await lena.goto(address);
      await expect(lena).toHaveURL(/\/support$/);
      await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
    }

    // She raises a request with a picture.
    await lena.getByRole('link', { name: 'New request' }).click();
    await expect(lena.getByRole('heading', { level: 1, name: 'New request' })).toBeVisible();
    await expect(lena.getByText(`About ${PUBLIC}`, { exact: true })).toBeVisible();
    await lena.getByRole('button', { name: 'Send request' }).click();
    await expect(lena.getByText('Choose what kind it is.')).toBeVisible();
    await expect(lena.getByText('Give it a title.')).toBeVisible();
    await checkAccessibility(lena, 'New request, refused');
    // What she typed waits for her when she leaves at once and comes back (customer review I1).
    await lena.getByLabel('Title').fill('Route export leaves out the last stop');
    const describe = lena.getByRole('textbox', { name: 'Describe it' });
    await describe.click();
    await lena.keyboard.type('Since Friday');
    await lena.locator('a[crumb]').click();
    await lena.getByRole('link', { name: 'New request' }).first().click();
    await expect(lena.getByLabel('Title')).toHaveValue('Route export leaves out the last stop');
    await expect(describe).toHaveText('Since Friday');
    await describe.click();
    await lena.keyboard.press('ControlOrMeta+a');
    await lena.keyboard.press('Backspace');
    await lena.getByRole('radio', { name: 'Something is broken' }).check();
    // The team's description editor with the portal's few tools on top: Bold, Italic, Link and the two lists (the owner's choice, 2026-12-17).
    await expect(lena.getByRole('toolbar').first().getByRole('button')).toHaveCount(5);
    await describe.click();
    await lena.keyboard.type('Since Friday the export drops the ');
    await lena.keyboard.press('ControlOrMeta+b');
    await lena.keyboard.type('last stop');
    await lena.keyboard.press('ControlOrMeta+b');
    await lena.keyboard.type('. Both morning routes.');
    await lena
      .locator('.attach input[type="file"]')
      .setInputFiles([PICTURE.pathname, SHEET.pathname]);
    await expect(lena.getByText('pad-after-fix.png')).toBeVisible();
    await lena.getByRole('button', { name: 'Send request' }).click();
    await expect(
      lena.getByRole('heading', { level: 1, name: 'Route export leaves out the last stop' }),
    ).toBeVisible();
    await expect(lena.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Request 1');
    await expect(lena.getByText('With the team', { exact: true })).toBeVisible();
    await expect(lena.getByText(/^Something is broken · opened by you /)).toBeVisible();
    await expect(lena.getByText(/^Only you and .+\.$/)).toBeVisible();
    await expect(lena.locator('app-message-entry .head b')).toHaveText(['You']);
    // Her text as she wrote it, its Markdown drawn; her picture as a picture, which opens in the viewer; her PDF as a line, whose pages the viewer draws.
    await expect(lena.locator('app-message-entry .prose strong')).toHaveText('last stop');
    await pictureOpens(lena, 'pad-after-fix.png');
    await lena.getByRole('button', { name: 'handover-sheet-riverside.pdf', exact: true }).click();
    const sheet = lena.getByRole('dialog', { name: 'handover-sheet-riverside.pdf, PDF' });
    await expect(
      sheet.getByRole('img', { name: 'handover-sheet-riverside.pdf, page 1' }),
    ).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'href',
      /^\/api\/v1\/portal\/files\/[0-9a-f-]+\/download$/,
    );
    await checkAccessibility(lena, 'the viewer in the portal');
    await lena.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(lena.locator('body')).not.toContainText(`${KEY}-1`);
    await checkAccessibility(lena, 'a request with the team');
    await lena.setViewportSize({ width: 390, height: 844 });
    expect(await lena.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(lena, 'a request with files at 390');
    await lena.setViewportSize({ width: 1440, height: 900 });

    // The team replies; she reads it and answers.
    await teamReply(
      page,
      `${KEY}-1`,
      'Thanks, Lena. We see it too: a stop after **18:00** drops out.',
    );
    await lena.reload();
    await expect(lena.getByText('The team replied', { exact: true })).toBeVisible();
    await expect(lena.getByText('a stop after 18:00 drops out.')).toBeVisible();
    await expect(
      lena.getByText('Anna K. replied. Write here if you need anything else.'),
    ).toBeVisible();
    // Her reply waits for her when she leaves at once and comes back, and is gone once sent (customer review I1).
    const box = lena.getByLabel('Add a message');
    await box.click();
    await lena.keyboard.type('Thanks, that is it.');
    await lena.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').first().click();
    await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
    await lena.goBack();
    await expect(box).toHaveText('Thanks, that is it.');
    await lena.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(lena.locator('app-message-entry').getByText('Thanks, that is it.')).toBeVisible();
    await expect(lena.getByText('With the team', { exact: true })).toBeVisible();
    await lena.reload();
    await expect(lena.locator('app-message-entry').getByText('Thanks, that is it.')).toBeVisible();
    await expect(box).toHaveText('');

    // Anna finishes it: for a week the box stays, saying until when (solved-when-shipped design, decision 3).
    await finishIssue(page, `${KEY}-1`);
    await lena.reload();
    await expect(lena.getByText('Solved today.')).toBeVisible();
    await expect(lena.getByLabel('Add a message')).toBeVisible();
    // The day with no-break spaces: it never wraps inside itself (review cs1 minor 1).
    await expect(
      lena.getByText(
        /^Still something wrong\? Tell us here until \w{3}\u00a0\d{1,2}\u00a0\w{3}\. The team gets it back\.$/,
      ),
    ).toBeVisible();
    await expect(lena.getByRole('link', { name: 'Raise a new request' })).toHaveCount(0);
    // After the week: no box, and a way to follow it up.
    weekOver(`${KEY}-1`);
    await lena.reload();
    await expect(lena.getByText(/^Solved on /)).toBeVisible();
    await expect(lena.getByLabel('Add a message')).toHaveCount(0);
    await lena.getByRole('link', { name: 'Raise a new request' }).click();
    await expect(
      lena.getByText('Follows your earlier request 1, “Route export leaves out the last stop”.'),
    ).toBeVisible();
    // The request she sent took its draft with it.
    await expect(lena.getByLabel('Title')).toHaveValue('');
    await expect(lena.getByRole('textbox', { name: 'Describe it' })).toHaveText('');
    await lena.setViewportSize({ width: 390, height: 844 });
    expect(await lena.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkAccessibility(lena, 'New request following another at 390');
    await lena.setViewportSize({ width: 1440, height: 900 });
    // A request still with the team, for the preview below.
    expect(await raiseRequest(lena, PUBLIC, 'Driver app signs out at noon', 'Since Monday.')).toBe(
      2,
    );

    // She opens the team's app, then signs out in that same tab: the team's sign-in is the team's, not the portal's.
    await lena.goto('/');
    await expect(lena).toHaveURL(/\/support$/);
    await lena.getByRole('button', { name: LENA.name }).click();
    await lena.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(lena.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    await lena.getByRole('link', { name: 'Team members: sign in with Google' }).click();
    await onTeamSignIn(lena);
    expect(teamFiles).toEqual([]);
  } finally {
    await customer.close();
  }

  // The mirror: a tab that showed the team's sign-in, in which she then signs in with her link, opens a team address afterwards and lands in the portal.
  const mirror = await browser.newContext();
  try {
    const lena = await mirror.newPage();
    await lena.goto('/');
    await onTeamSignIn(lena);
    await sameDocument(lena, '/support/sign-in/link?token=from-the-mail');
    await expect(lena.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    // The stack sends no mail to follow: the session is the development sign-in's, the link's answer is played.
    const signedIn = await lena.request.post('/api/auth/dev/sign-in', {
      data: { email: LENA.email, name: LENA.name },
      headers: { origin: new URL(lena.url()).origin },
    });
    expect(signedIn.status()).toBe(200);
    await lena.route('**/api/v1/portal/sign-in', (route) =>
      route.fulfill({ json: { next: '/support' } }),
    );
    await lena.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
    await sameDocument(lena, `/projects/${KEY}/issues`);
    await expect(lena).toHaveURL(/\/support$/);
    await expect(lena.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
  } finally {
    await mirror.close();
  }

  // Anna views the portal as the company, read-only.
  const view = await page.context().newPage();
  await view.goto(`/support?preview=${companyId}`);
  await expect(view.getByRole('region', { name: 'Viewing as a customer' })).toContainText(
    `You are seeing the support of ${COMPANY} as ${LENA.name} sees it. Nothing can be sent from here.`,
  );
  await expect(view.getByRole('heading', { level: 1, name: PUBLIC })).toBeVisible();
  await expect(view.getByRole('link', { name: 'New request' })).toHaveCount(0);
  await checkAccessibility(view, 'the portal viewed as a customer');
  await view.getByRole('button', { name: 'Finished' }).click();
  await view.getByRole('link', { name: /Route export leaves out the last stop/ }).click();
  await expect(view).toHaveURL(/\/support\/requests\/1$/);
  await view.reload();
  await expect(view.getByText(/^Solved on /)).toBeVisible();
  // Her picture, as the company sees it.
  await pictureOpens(view, 'pad-after-fix.png');
  await expect(view.getByRole('link', { name: 'Raise a new request' })).toHaveCount(0);
  await expect(view.getByLabel('Add a message')).toHaveCount(0);
  // A live request, after a reload, offers nothing to send either.
  await view.goto('/support/requests/2');
  await view.reload();
  await expect(view.getByText('With the team', { exact: true })).toBeVisible();
  await expect(view.getByLabel('Add a message')).toHaveCount(0);
  await expect(view.locator('input[type="file"]')).toHaveCount(0);
  await expect(view.getByRole('button', { name: 'Attach files' })).toHaveCount(0);
  await view.goto('/support/new');
  await expect(view).toHaveURL(/\/support$/);
  await view.getByRole('button', { name: 'Back to wilco' }).click();
  await expect(view.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
});

test('a file the portal cannot send is said as it is chosen and never sent, and on a phone the filter takes one line and a long title leaves the conversation in the first screen (role scan 2026-12-20)', async ({
  page,
  browser,
}) => {
  const key = `M${tail}`;
  const product = `Yard check ${tail}`;
  const kasia = { name: `Kasia W. ${run}`, email: `kasia.${run}@oakline.example` };
  // 70 characters: five lines of the display face on a phone before the fix.
  const title = 'Driver app shows the wrong depot after the morning update on every van';
  await signInAnna(page);
  const made = await page.request.post('/api/v1/projects', {
    data: { key, name: 'Yard', template: 'software' },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(made.ok()).toBe(true);
  await serviceOn(page, key, { publicName: product });
  await addCustomer(page, {
    company: `Oakline Freight ${tail}`,
    name: kasia.name,
    email: kasia.email,
    projects: [key],
  });
  const customer = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const them = await customer.newPage();
    await signInCustomer(them, kasia.email, kasia.name);
    await them.getByRole('link', { name: 'New request' }).first().click();
    await expect(them.getByText('Screenshots, photos or logs, up to 25 MB each.')).toBeVisible();
    await them.getByRole('radio', { name: 'Something is broken' }).check();
    await them.getByLabel('Title').fill(title);
    await them.getByRole('textbox', { name: 'Describe it' }).click();
    await them.keyboard.type('Since the update at 6:00 the header says Gdansk.');
    await them.locator('.attach input[type="file"]').setInputFiles([
      {
        name: 'pad-after-fix.png',
        mimeType: 'image/png',
        buffer: readFileSync(PICTURE),
      },
      { name: 'setup-driver.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
      {
        name: 'big-route-log.txt',
        mimeType: 'text/plain',
        buffer: Buffer.alloc(26 * 1024 * 1024, 65),
      },
    ]);
    const row = (name: string) => them.locator('app-portal-files li').filter({ hasText: name });
    await expect(row('setup-driver.exe')).toContainText('This kind is not allowed.');
    await expect(row('big-route-log.txt')).toContainText('Too large: 25 MB at most.');
    await expect(row('pad-after-fix.png').locator('[role="alert"]')).toHaveCount(0);
    await checkAccessibility(them, 'New request with files it cannot send');
    await them.getByRole('button', { name: 'Send request' }).click();
    await expect(them.getByRole('heading', { level: 1, name: title })).toBeVisible();
    // The sent request shows only what was sent: the picture, no row of the others, no failure.
    await expect(
      them.locator('app-message-entry').getByRole('button', { name: /^Open pad-after-fix\.png/ }),
    ).toBeVisible();
    await expect(them.locator('body')).not.toContainText('setup-driver.exe');
    await expect(them.locator('body')).not.toContainText('big-route-log.txt');
    await expect(them.getByText('Could not be sent.')).toHaveCount(0);

    // A long title stays the reading page's title at 1440, and takes the section size on a phone, so the conversation starts in the first screen.
    const size = () =>
      them.getByRole('heading', { level: 1 }).evaluate((h1) => getComputedStyle(h1).fontSize);
    expect(await size()).toBe('44px');
    await them.setViewportSize({ width: 390, height: 844 });
    await expect.poll(size).toBe('28px');
    expect((await them.locator('app-message-entry').first().boundingBox())!.y).toBeLessThan(844);
    await checkAccessibility(them, 'a request with a long title at 390');
    // And the requests' filter takes one line down to 360, whichever choice is pressed (its words are bolder), with every target at least 24 × 24.
    await them.goto('/support');
    const choices = them.getByRole('group', { name: 'Show' }).getByRole('button');
    await expect(choices).toHaveCount(4);
    for (const width of [390, 375, 360]) {
      await them.setViewportSize({ width, height: 844 });
      for (let pressed = 0; pressed < 4; pressed++) {
        await choices.nth(pressed).click();
        await expect(choices.nth(pressed)).toHaveAttribute('aria-pressed', 'true');
        const boxes = await choices.evaluateAll((buttons) =>
          buttons.map((button) => {
            const { top, width, height } = button.getBoundingClientRect();
            return { top, width, height };
          }),
        );
        expect(new Set(boxes.map((box) => box.top)).size, `one line at ${width}`).toBe(1);
        for (const box of boxes)
          expect(Math.min(box.width, box.height), `a target at ${width}`).toBeGreaterThanOrEqual(
            24,
          );
        expect(
          await them.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `nothing sideways at ${width}`,
        ).toBe(true);
      }
    }
  } finally {
    await customer.close();
  }
});
