import { expect, test, type Page } from '@playwright/test';
import { checkAccessibility } from '../accessibility.js';
import { createIssue, expectIssueList } from '../issues.js';
import { stampNow } from '../stamp.js';

// The flows share one database during a run: the project and the person are new on every run, so no other flow meets them.
const run = stampNow().toString(36);
const tail = run.slice(-6).toUpperCase();
const KEY = `S${tail}`;
const SECRET = `Secret ${run}`;
const PIOTR = `Piotr P. ${run}`;

async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}

test('a private project: hidden from a Member, read-only for a Viewer, hidden again once removed', async ({
  page,
  browser,
}) => {
  await signIn(page, 'anna@example.com', 'Anna K.');
  const second = await browser.newContext();
  try {
    const piotr = await second.newPage();
    await signIn(piotr, `piotr.p.${run}@example.com`, PIOTR);

    // A second Ideas board is refused, and the form says why, not "Try again" (flow scan 2026-12-18). The organisation's board first, as on every real database.
    const board = await page.request.post('/api/v1/projects', {
      data: { key: 'IDEA', name: 'Ideas', template: 'ideas' },
      headers: { origin: new URL(page.url()).origin },
    });
    expect([201, 409]).toContain(board.status());
    await page.locator('app-page-header').getByRole('link', { name: 'New project' }).click();
    await page.getByLabel('Name', { exact: true }).fill(`More ideas ${run}`);
    await page.getByRole('radio', { name: /^Ideas/ }).check();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(
      page.getByText('The organisation already has its Ideas board. Pick another template.'),
    ).toBeVisible();
    await expect(page.getByText('The project could not be created. Try again.')).toHaveCount(0);

    // Anna creates it as private, with one issue.
    await page.getByRole('radio', { name: /^Software team/ }).check();
    await page.getByLabel('Name', { exact: true }).fill(SECRET);
    await page.getByLabel('Key', { exact: true }).fill(KEY);
    await page.getByRole('radio', { name: 'Private' }).check();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expectIssueList(page, SECRET);
    await expect(page.getByText('Visible to its members and to organisation Owners')).toBeVisible();
    await createIssue(page, 'Contract renewal for the depot lease');
    await expect(
      page.getByRole('link', { name: new RegExp(`${KEY}-1 Contract renewal`) }),
    ).toBeVisible();

    // Piotr, an organisation Member without a role in it, cannot tell it from a missing project.
    await piotr.goto(`/projects/${KEY}/issues`);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Project not found' })).toBeVisible();
    // A link to its issue says whom to ask, and the same as a key that does not exist: it reveals nothing (flow scan 2026-12-18).
    const said: string[] = [];
    for (const key of [`${KEY}-1`, `${KEY}-99`]) {
      await piotr.goto(`/issues/${key}`);
      await expect(piotr.getByRole('heading', { level: 1, name: 'Issue not found' })).toBeVisible();
      said.push(await piotr.locator('app-page-state').innerText());
    }
    expect(said[0]).toContain('If someone sent you this link, ask them to add you to its project.');
    expect(said[1]).toBe(said[0]);

    // Anna adds him as a Viewer on its members screen.
    await page.getByRole('link', { name: 'Members' }).click();
    await page.getByRole('button', { name: /^Person to add/ }).click();
    await page.getByRole('searchbox', { name: 'Find a person' }).fill(PIOTR);
    await page.getByRole('option', { name: PIOTR, exact: true }).click();
    await page.getByRole('button', { name: /^Role to give/ }).click();
    await page.getByRole('option', { name: 'Viewer', exact: true }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const members = page.getByRole('list', { name: 'Members' });
    await expect(members.getByText(PIOTR, { exact: true })).toBeVisible();
    await checkAccessibility(page, 'the members screen');

    // Piotr reads it, and changes nothing: no New issue, no edit controls.
    await piotr.goto(`/projects/${KEY}/issues`);
    await expectIssueList(piotr, SECRET);
    await expect(piotr.getByRole('button', { name: 'New issue' })).toHaveCount(0);
    // C opens nothing for a reader.
    await piotr.keyboard.press('c');
    await expect(piotr.getByRole('dialog')).toHaveCount(0);
    // Enter on the row's link goes to the issue's page (a plain click only previews it beside the list).
    await piotr.getByRole('link', { name: new RegExp(`${KEY}-1 Contract renewal`) }).focus();
    await piotr.keyboard.press('Enter');
    await expect(piotr.getByRole('heading', { level: 1 })).toHaveText(
      'Contract renewal for the depot lease',
    );
    await expect(piotr.getByRole('heading', { level: 1 }).getByRole('button')).toHaveCount(0);
    await expect(piotr.getByRole('button', { name: /^Assignee/ })).toHaveCount(0);
    await checkAccessibility(piotr, 'the issue page for a Viewer');

    // Anna removes him: the dialog says what he loses. "More for" is the small round button the people screen has, a 24 × 24 target at least, ringed while its menu (at least 200 px wide) is open.
    const more = page.getByRole('button', { name: `More for ${PIOTR}` });
    const box = (await more.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    expect(await more.evaluate((button) => getComputedStyle(button).borderRadius)).not.toBe('0px');
    await more.click();
    await expect(more).not.toHaveCSS('box-shadow', 'none');
    expect((await page.getByRole('menu').boundingBox())!.width).toBeGreaterThanOrEqual(200);
    await page.getByRole('menuitem', { name: /^Remove/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`${PIOTR} will no longer see ${SECRET}`);
    await checkAccessibility(page, 'the remove dialog');
    await dialog.getByRole('button', { name: `Remove ${PIOTR}` }).click();
    await expect(members.getByText(PIOTR, { exact: true })).toHaveCount(0);

    // And he no longer finds it.
    await piotr.goto(`/projects/${KEY}/issues`);
    await expect(piotr.getByRole('heading', { level: 1, name: 'Project not found' })).toBeVisible();
  } finally {
    await second.close();
  }
});
