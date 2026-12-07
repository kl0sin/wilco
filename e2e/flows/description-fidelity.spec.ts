import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { stampNow } from '../stamp.js';

// What a person types into a description changes that description by exactly what was typed (with the delimiters of a mark it took from the text before it) (design 2026-11-24, decision 1; review fix round 1, I4): every document of the editor's corpus and of the review's hostile set is opened in the real editor in Chrome, typed into with the keyboard at one place (the end or the middle of a paragraph, a list item, a table cell, in turn), saved with Ctrl/⌘+Enter and read back through the API. The stored text less the typed words must be the document byte for byte, line endings and final newline included. Typing in a browser is what the unit corpus cannot do: it is where ProseMirror reads the DOM again, the way soft line breaks once turned into hard ones.

const KEY = `Q${stampNow().toString(36).toUpperCase().slice(-7)}`;
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const read = (file: string) =>
  JSON.parse(
    readFileSync(new URL(`../../apps/web/src/app/issues/${file}`, import.meta.url), 'utf8'),
  ) as {
    name: string;
    markdown: string;
  }[];
// With the mention documents (For you plan, Task 4a.3): a mention is one atom the typing goes around, and comes back as the stored form, byte for byte.
const DOCUMENTS = [
  ...read('description-corpus.json'),
  ...read('description-hostile.json'),
  ...read('description-mentions.json'),
];
const KINDS = ['end', 'middle', 'item', 'cell'] as const;
type Kind = (typeof KINDS)[number];
const TYPED = ' zq typed';

/** Puts the caret where `kind` types, outside kept blocks; false when the document has no such place. */
function caret(page: Page, kind: Kind): Promise<boolean> {
  return page.evaluate((kind) => {
    const text = document.querySelector<HTMLElement>('.ProseMirror')!;
    const free = (node: Element) => !node.closest('.wl-kept');
    const pick = (selector: string) =>
      [...text.querySelectorAll(selector)].find((node) => free(node) && node.textContent?.trim());
    const at =
      kind === 'item'
        ? pick('li p')
        : kind === 'cell'
          ? pick('td p, th p')
          : [...text.children].find(
              (node) => node.tagName === 'P' && free(node) && node.textContent?.trim(),
            );
    if (!at) return false;
    const range = document.createRange();
    if (kind === 'middle') {
      const walker = document.createTreeWalker(at, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const space = (node.textContent ?? '').indexOf(' ', 1);
        if (space > 0) {
          range.setStart(node, space);
          break;
        }
      }
      if (range.startContainer === document) return false;
    } else {
      range.selectNodeContents(at);
      range.collapse(false);
    }
    text.focus();
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    return true;
  }, kind);
}

test('typing into each document of the corpus changes it by exactly what was typed', async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Depot floor', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  const dirty: string[] = [];
  let typed = 0;
  for (const [n, { name, markdown }] of DOCUMENTS.entries()) {
    // Over the limit with the typed words: nothing would be saved.
    if (markdown.length + TYPED.length > 50_000) continue;
    const issue = await page.request.post(`/api/v1/projects/${KEY}/issues`, {
      data: { title: name.slice(0, 200) || 'Untitled', description: markdown },
      headers: origin(page),
    });
    expect(issue.ok(), name).toBe(true);
    const { key } = (await issue.json()) as { key: string };
    await page.goto(`/issues/${key}`);
    await page.getByRole('button', { name: 'Edit description' }).click();
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
    // The kind turns with the document, the first that has a place.
    const kinds = [...KINDS.slice(n % KINDS.length), ...KINDS.slice(0, n % KINDS.length)];
    let kind: Kind | null = null;
    for (const each of kinds)
      if (await caret(page, each)) {
        kind = each;
        break;
      }
    if (!kind) {
      await page.keyboard.press('Escape');
      continue;
    }
    await page.keyboard.type(TYPED);
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith(`/issues/${key}`),
    );
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await saved).ok(), name).toBe(true);
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
    const stored = (
      (await (await page.request.get(`/api/v1/issues/${key}`)).json()) as {
        description: string;
      }
    ).description;
    typed++;
    // The typed words, inside the delimiters of a mark they took from the text before them (bold going on after a link ends).
    const words = /\s(?:(\*\*|__|\*|_|~~)zq typed\1|zq typed)/g;
    if ((stored.match(words) ?? []).length !== 1 || stored.replace(words, '') !== markdown)
      dirty.push(`${name} (${kind}): ${JSON.stringify(markdown)} became ${JSON.stringify(stored)}`);
  }
  expect(dirty).toEqual([]);
  // The documents with a place to type outside kept blocks (and under the limit with the typed words); a paragraph of a picture from another host alone is one, as the picture shows as a link's words (WILCO_REMOTE_IMAGES is off).
  expect(typed).toBe(106);
});
