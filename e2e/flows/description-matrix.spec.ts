import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { canonical, readView, unitsTouched } from '../description-oracle.js';
import { stampNow } from '../stamp.js';

// The description editor held to the review's matrices (fix round 2) in the real app in Chrome, typed with the keyboard and saved with Ctrl/⌘+Enter, with no expectation written per case: every case is held to the two checks of `description-oracle.ts` (no line outside the touched unit changed, its ending included; the stored Markdown, drawn as the read view draws it, holds what the editor showed at save), and every document to a third: opened and saved with nothing typed, or with everything typed undone, it sends no PATCH.
// The documents are the review's 52 (`description-documents.json`), each in LF, CRLF, mixed and CR-only endings; the edits are the review's kinds of typing, and its formatting and structure actions on one styled document. CI runs a fixed sample: every document once, with the edit kind and the endings turning with it, and every action once, its endings turning. `WILCO_DESCRIPTION_MATRIX=full` runs every pair (1,900 cases, some 5 minutes).

const FULL = process.env['WILCO_DESCRIPTION_MATRIX'] === 'full';
const KEY = `M${stampNow().toString(36).toUpperCase().slice(-7)}`;
const PAGES = 4;
const origin = (page: Page) => ({ origin: new URL(page.url()).origin });
const DOCUMENTS = JSON.parse(
  readFileSync(new URL('../description-documents.json', import.meta.url), 'utf8'),
) as { name: string; markdown: string }[];

const ENDINGS = ['lf', 'crlf', 'mixed', 'cr'] as const;
type Ending = (typeof ENDINGS)[number];
const withEndings = (markdown: string, ending: Ending) =>
  ending === 'crlf'
    ? markdown.replace(/\n/g, '\r\n')
    : ending === 'cr'
      ? markdown.replace(/\n/g, '\r')
      : ending === 'mixed'
        ? markdown
            .split('\n')
            .map((line, i, all) => line + (i === all.length - 1 ? '' : i % 2 ? '\r\n' : '\n'))
            .join('')
        : markdown;

const MOD = 'ControlOrMeta';
const editorOf = (page: Page) =>
  page.getByRole('textbox', { name: 'Description', exact: true }).first();

/** Puts the caret (or a selection) where a kind of typing goes, outside kept blocks; false when the document has no such place. */
function place(page: Page, kind: string): Promise<boolean> {
  return page.evaluate((kind) => {
    const pm = document.querySelector<HTMLElement>('.ProseMirror')!;
    const free = (el: Element) => !el.closest('.wl-kept');
    const blocks = [...pm.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].filter(
      (el) => free(el) && el.textContent?.trim(),
    );
    const paragraph =
      blocks.find((el) => el.tagName === 'P' && !el.closest('li, td, th')) ?? blocks[0];
    const outside = blocks.filter((el) => !el.closest('td, th'));
    const middle = outside[Math.floor(outside.length / 2)];
    const texts = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) =>
          node.parentElement?.closest('[data-soft-break]')
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT,
      });
      const out: Text[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) out.push(node as Text);
      return out;
    };
    const set = (range: Range) => {
      pm.focus();
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    };
    const endOf = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      set(range);
      return true;
    };
    const word = (el: Element | undefined) => {
      for (const text of el ? texts(el) : []) {
        const all = [...text.data.matchAll(/[\p{L}\p{N}]{4,}/gu)];
        const found = all[Math.floor(all.length / 2)];
        if (found) return { text, at: found.index, length: found[0].length };
      }
      return null;
    };
    const at = (text: Text, from: number, to = from) => {
      const range = document.createRange();
      range.setStart(text, from);
      range.setEnd(text, to);
      set(range);
      return true;
    };
    switch (kind) {
      case 'end':
        return !!paragraph && endOf(paragraph);
      case 'middle':
      case 'backspace':
      case 'word': {
        const found = word(middle);
        if (!found) return false;
        if (kind === 'word') return at(found.text, found.at, found.at + found.length);
        return at(found.text, found.at + (kind === 'middle' ? 2 : 3));
      }
      case 'item': {
        const p = [...pm.querySelectorAll('li')].filter(free)[1]?.querySelector('p');
        return !!p && endOf(p);
      }
      case 'cell': {
        const cell = [...pm.querySelectorAll('td')].filter(free).pop();
        return !!cell && endOf(cell.querySelector('p') ?? cell);
      }
      case 'split': {
        const p = [...pm.querySelectorAll('li')].filter(free)[0]?.querySelector('p');
        const text = p && texts(p).find((each) => each.data.indexOf(' ', 1) > 0);
        return !!text && at(text, text.data.indexOf(' ', 1) + 1);
      }
      case 'join': {
        const tops = [...pm.children];
        const i = tops.findIndex(
          (el, i) =>
            i > 0 &&
            el.tagName === 'P' &&
            tops[i - 1]!.tagName === 'P' &&
            free(el) &&
            free(tops[i - 1]!) &&
            el.textContent?.trim(),
        );
        if (i < 0) return false;
        let node: Node = tops[i]!;
        while (node.firstChild) node = node.firstChild;
        const range = document.createRange();
        range.setStart(node, 0);
        set(range);
        return true;
      }
    }
    return false;
  }, kind);
}

const KINDS: Record<string, (page: Page) => Promise<unknown>> = {
  end: (page) => page.keyboard.type(' Zed'),
  middle: (page) => page.keyboard.type('Q'),
  backspace: (page) => page.keyboard.press('Backspace'),
  word: (page) => page.keyboard.press('Backspace'),
  item: (page) => page.keyboard.type(' Zed'),
  cell: (page) => page.keyboard.type(' Zed'),
  split: async (page) => {
    await page.keyboard.press('Enter');
    await page.keyboard.type('Zed ');
  },
  join: (page) => page.keyboard.press('Backspace'),
};

/** The styled document the formatting actions run on. */
const STYLED = [
  'Intro paragraph with _italic_ words and a bare link https://example.com/a?x=1&y=2 here,',
  'wrapped onto a second line by the author',
  'and a third.',
  '',
  '## Plan heading',
  '',
  '* first bullet with _em_',
  '* second bullet',
  '  * nested star',
  '  * nested two',
  '* third bullet',
  '',
  '1) step one',
  '2) step two',
  '3) step three',
  '',
  '* [ ] open task',
  '* [x] done task',
  '',
  '| Col | Other |',
  '|-|-|',
  '|a|b|',
  '|cell c|_d_|',
  '',
  '```',
  'npm i -g dispatch',
  '```',
  '',
  '> Quoted line one',
  '> quoted line two with _em_.',
  '',
  'Closing paragraph with <https://example.com/auto> autolink',
  'and __strong__ text.',
  '',
].join('\n');

/** The caret in the first text holding `hay`: at its start plus `at`, before `at` when a string, or at its end. */
async function caret(page: Page, hay: string, at: number | string | 'end' = 0) {
  const found = await page.evaluate(
    ([hay, at]) => {
      const pm = document.querySelector<HTMLElement>('.ProseMirror')!;
      const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
        const i = node.data.indexOf(hay);
        if (i < 0) continue;
        const offset =
          at === 'end'
            ? i + hay.length
            : typeof at === 'string'
              ? i + hay.indexOf(at)
              : i + Number(at);
        const range = document.createRange();
        range.setStart(node, offset);
        pm.focus();
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
        return true;
      }
      return false;
    },
    [hay, at] as const,
  );
  expect(found, hay).toBe(true);
}

async function select(page: Page, hay: string, part: string) {
  await caret(page, hay, part);
  for (let i = 0; i < part.length; i++) await page.keyboard.press('Shift+ArrowRight');
}

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};
const SHORTCUT = {
  bold: `${MOD}+b`,
  italic: `${MOD}+i`,
  h2: `${MOD}+Alt+2`,
  bullets: `${MOD}+Shift+8`,
  numbers: `${MOD}+Shift+7`,
  tasks: `${MOD}+Shift+9`,
  quote: `${MOD}+Shift+b`,
  code: `${MOD}+Alt+c`,
};
const link = async (page: Page, href: string) => {
  await page.keyboard.press(`${MOD}+k`);
  const popover = page.getByRole('dialog', { name: 'Link' });
  await expect(popover.getByRole('textbox', { name: 'Address' })).toBeFocused();
  await page.keyboard.type(href);
  await page.keyboard.press('Enter');
  await expect(popover).toHaveCount(0);
  await expect(editorOf(page)).toBeFocused();
};
const backOver = async (page: Page, count: number) => {
  for (let i = 0; i < count; i++) await page.keyboard.press('Shift+ArrowLeft');
  await press(page, 'Backspace', 'Backspace');
};

const ACTIONS: Record<string, (page: Page) => Promise<unknown>> = {
  'bold a word': async (p) => (
    await select(p, 'Intro paragraph', 'paragraph'),
    press(p, SHORTCUT.bold)
  ),
  'bold a word on a wrapped line': async (p) => (
    await select(p, 'wrapped onto', 'onto'),
    press(p, SHORTCUT.bold)
  ),
  'unbold strong': async (p) => (await select(p, 'strong', 'strong'), press(p, SHORTCUT.bold)),
  'italic in an item': async (p) => (
    await select(p, 'second bullet', 'second'),
    press(p, SHORTCUT.italic)
  ),
  'bold in a numbered item': async (p) => (
    await select(p, 'step two', 'two'),
    press(p, SHORTCUT.bold)
  ),
  'bold in a nested item': async (p) => (
    await select(p, 'nested two', 'two'),
    press(p, SHORTCUT.bold)
  ),
  'bold in a quote': async (p) => (
    await select(p, 'Quoted line one', 'Quoted'),
    press(p, SHORTCUT.bold)
  ),
  'link a word': async (p) => (
    await select(p, 'Intro paragraph', 'Intro'),
    link(p, 'https://example.com/b?q=1&r=2')
  ),
  'link in an item': async (p) => (
    await select(p, 'second bullet', 'second'),
    link(p, 'https://example.com/i')
  ),
  'heading from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.h2)
  ),
  'heading and back': async (p) => (await caret(p, 'Intro', 3), press(p, SHORTCUT.h2, SHORTCUT.h2)),
  'heading to paragraph': async (p) => (await caret(p, 'Plan', 2), press(p, SHORTCUT.h2)),
  'bullets from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.bullets)
  ),
  'numbers from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.numbers)
  ),
  'task from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.tasks)
  ),
  'quote from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.quote)
  ),
  'code from a wrapped paragraph': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.code)
  ),
  'bullets and back': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.bullets, SHORTCUT.bullets)
  ),
  'task and back': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.tasks, SHORTCUT.tasks)
  ),
  'quote and back': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.quote, SHORTCUT.quote)
  ),
  'code and back': async (p) => (
    await caret(p, 'Intro', 3),
    press(p, SHORTCUT.code, SHORTCUT.code)
  ),
  'an item out of its list': async (p) => (
    await caret(p, 'third bullet', 2),
    press(p, SHORTCUT.bullets)
  ),
  'Enter in a paragraph': async (p) => (
    await caret(p, 'Intro paragraph', 'end'),
    press(p, 'Enter')
  ),
  'Enter on a wrapped line': async (p) => (
    await caret(p, 'wrapped onto a second', 'end'),
    press(p, 'Enter')
  ),
  'Enter in an item': async (p) => (await caret(p, 'second bullet', 7), press(p, 'Enter')),
  'Enter in a heading': async (p) => (await caret(p, 'Plan heading', 4), press(p, 'Enter')),
  'a new bullet': async (p) => (
    await caret(p, 'third bullet', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('fourth bullet')
  ),
  'a new step': async (p) => (
    await caret(p, 'step three', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('step four')
  ),
  'a new task': async (p) => (
    await caret(p, 'done task', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('new task')
  ),
  'out of the bullets': async (p) => (
    await caret(p, 'third bullet', 'end'),
    await press(p, 'Enter', 'Enter'),
    p.keyboard.type('After the list.')
  ),
  'out of the steps': async (p) => (
    await caret(p, 'step three', 'end'),
    await press(p, 'Enter', 'Enter'),
    p.keyboard.type('After steps.')
  ),
  'out of the tasks': async (p) => (
    await caret(p, 'done task', 'end'),
    await press(p, 'Enter', 'Enter'),
    p.keyboard.type('After tasks.')
  ),
  'bold typed in a cell': async (p) => {
    await caret(p, 'cell c', 'end');
    await p.keyboard.type(' and ');
    await press(p, SHORTCUT.bold);
    await p.keyboard.type('bold');
    await press(p, SHORTCUT.bold);
    await p.keyboard.type(' text');
  },
  'bold a cell': async (p) => (await select(p, 'cell c', 'cell'), press(p, SHORTCUT.bold)),
  'Tab in a bullet': async (p) => (await caret(p, 'third bullet', 2), press(p, 'Tab')),
  'Tab in a step': async (p) => (await caret(p, 'step two', 2), press(p, 'Tab')),
  'Shift+Tab in a nested item': async (p) => (
    await caret(p, 'nested star', 2),
    press(p, 'Shift+Tab')
  ),
  'typing in a nested item': async (p) => (
    await caret(p, 'nested two', 'end'),
    p.keyboard.type(' edited')
  ),
  'a new nested item': async (p) => (
    await caret(p, 'nested two', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('nested three')
  ),
  'arrows through a nested list': async (p) => (
    await caret(p, 'first bullet', 0),
    await press(p, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'End'),
    p.keyboard.type(' Z')
  ),
  'tick a task': (p) => p.locator('.ProseMirror input[type=checkbox]').first().click(),
  'untick a task': (p) => p.locator('.ProseMirror input[type=checkbox]').nth(1).click(),
  'tick and untick': async (p) => {
    const box = p.locator('.ProseMirror input[type=checkbox]').first();
    await box.click();
    await box.click();
  },
  'delete the heading': async (p) => (await caret(p, 'Plan heading', 'end'), backOver(p, 12)),
  'delete an item': async (p) => (await caret(p, 'second bullet', 'end'), backOver(p, 13)),
  'select all and delete': async (p) => (
    await caret(p, 'Intro', 0),
    press(p, `${MOD}+a`, 'Backspace')
  ),
  'a paragraph in a quote': async (p) => (
    await caret(p, 'Quoted line one', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('Inserted quoted paragraph')
  ),
  'a list in a quote': async (p) => (
    await caret(p, 'Quoted line one', 'end'),
    await press(p, 'Enter'),
    p.keyboard.type('- quoted item')
  ),
  'typing in a quote': async (p) => (
    await caret(p, 'Quoted line one', 'end'),
    p.keyboard.type(' typed')
  ),
  'a typed rule under a line': async (p) => (
    await select(p, 'and a third.', 'and a third.'),
    p.keyboard.type('---')
  ),
  'a typed entity': async (p) => (
    await caret(p, 'and a third.', 'end'),
    p.keyboard.type(' &mdash; Piotr &copy;')
  ),
  // Review 3: typed text marked reads as more, a merge by Backspace, a fence inside code, a block start in a cell, spaces before a soft wrap, the first word of an ordered item.
  'an address typed at the end of an item': async (p) => (
    await caret(p, 'second bullet', 'end'),
    p.keyboard.type(' www.example.com')
  ),
  'an email typed in a paragraph': async (p) => (
    await caret(p, 'and a third.', 'end'),
    p.keyboard.type(' anna@example.com')
  ),
  'Backspace twice at the start of an item': async (p) => (
    await caret(p, 'third bullet', 0),
    press(p, 'Backspace', 'Backspace')
  ),
  'a fence typed in a code block': async (p) => {
    await caret(p, 'npm i -g dispatch', 'end');
    await press(p, 'Enter');
    await p.keyboard.type('```');
    await press(p, 'Enter');
    await p.keyboard.type('more');
  },
  'a list typed at the start of a cell': async (p) => (
    await caret(p, 'cell c', 0),
    p.keyboard.type('- ')
  ),
  'spaces typed before a soft wrap': async (p) => (
    await caret(p, 'wrapped onto a second line by the author', 'end'),
    p.keyboard.type(' end  ')
  ),
  'the first word of a step deleted': async (p) => {
    await caret(p, 'step one', 0);
    for (let i = 0; i < 4; i++) await press(p, 'Shift+ArrowRight');
    await press(p, 'Backspace');
  },
  'two new lists': async (p) => {
    await caret(p, ' text.', 'end');
    await press(p, 'Enter', SHORTCUT.bullets);
    await p.keyboard.type('Open the cart');
    await press(p, 'Enter');
    await p.keyboard.type('Press Retry');
    await press(p, 'Enter', 'Enter', SHORTCUT.tasks);
    await p.keyboard.type('Reproduce on staging');
  },
};

type Case = {
  name: string;
  markdown: string;
  edit: (page: Page) => Promise<unknown>;
  /** Where the edit goes, for a typing kind: false when the document has none. */
  where?: string;
  units: number;
  /** Also open and save it untouched, and with everything typed undone. */
  untouched: boolean;
};

const cases: Case[] = [];
for (const [n, { name, markdown }] of DOCUMENTS.entries()) {
  const kinds = Object.keys(KINDS);
  const pairs = FULL
    ? kinds.flatMap((kind) => ENDINGS.map((ending) => [kind, ending] as const))
    : [[kinds[n % kinds.length]!, ENDINGS[n % ENDINGS.length]!] as const];
  for (const [i, [kind, ending]] of pairs.entries())
    cases.push({
      name: `${name} / ${kind} [${ending}]`,
      markdown: withEndings(markdown, ending),
      edit: KINDS[kind]!,
      where: kind,
      units: kind === 'join' ? 2 : 1,
      untouched: !FULL || i % kinds.length === 0,
    });
}
for (const [n, [name, edit]] of Object.entries(ACTIONS).entries())
  for (const ending of FULL ? ENDINGS : [ENDINGS[n % ENDINGS.length]!])
    cases.push({
      name: `${name} [${ending}]`,
      markdown: withEndings(STYLED, ending),
      edit,
      // Joining one item into another, or two new lists, touches two units.
      units:
        name === 'select all and delete'
          ? 99
          : ['two new lists', 'Backspace twice at the start of an item'].includes(name)
            ? 2
            : 1,
      untouched: n === 0,
    });

/** Ctrl/⌘+Enter in the editor; the PATCH it sent, or null when it sent none. */
async function commit(page: Page, key: string) {
  let sent: Promise<string> | null = null;
  const watch = (request: { method(): string; url(): string }) => {
    if (request.method() === 'PATCH' && request.url().endsWith(`/issues/${key}`))
      sent = page
        .waitForResponse((response) => response.request() === request)
        .then((response) => String(response.status()));
  };
  page.on('request', watch);
  await page.keyboard.press(`${MOD}+Enter`);
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
  page.off('request', watch);
  return sent ? await sent : null;
}

async function edit(page: Page) {
  await page.getByRole('button', { name: 'Edit description' }).click();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  await expect(editorOf(page)).toBeFocused();
}

/** The cases that had a place for their edit and were checked. */
let edited = 0;

/** Runs one case; what broke the checks, or [] when it holds. */
async function run(page: Page, each: Case): Promise<string[]> {
  const problems: string[] = [];
  const issue = await page.request.post(`/api/v1/projects/${KEY}/issues`, {
    data: { title: each.name.slice(0, 200), description: each.markdown },
    headers: origin(page),
  });
  if (!issue.ok())
    return [`${each.name}: the issue was not created (${issue.status()} ${await issue.text()})`];
  const { key } = (await issue.json()) as { key: string };
  await page.goto(`/issues/${key}`);
  const storedNow = async () =>
    ((await (await page.request.get(`/api/v1/issues/${key}`)).json()) as { description: string })
      .description;
  if (each.untouched) {
    await edit(page);
    if ((await commit(page, key)) !== null) problems.push('a PATCH with nothing edited');
    await edit(page);
    // Focus is at the end of the text.
    await page.keyboard.type(' temp word');
    await press(page, 'Enter');
    await page.keyboard.type('new para');
    await press(page, 'Backspace', 'Backspace');
    for (
      let i = 0;
      i < 40 &&
      (await page.evaluate(() =>
        (
          document.querySelector('.ProseMirror') as unknown as {
            editor: { can(): { undo(): boolean } };
          }
        ).editor
          .can()
          .undo(),
      ));
      i++
    )
      await page.keyboard.press(`${MOD}+z`);
    if ((await commit(page, key)) !== null) problems.push('a PATCH after everything was undone');
  }
  await edit(page);
  if (each.where && !(await place(page, each.where))) return problems;
  edited++;
  await each.edit(page);
  // What the editor shows at the save, and the blocks it keeps as their source.
  const [html, kept] = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')!;
    return [
      pm.innerHTML,
      [...pm.querySelectorAll('.wl-kept code')].map((code) => code.textContent ?? ''),
    ] as const;
  });
  const status = await commit(page, key);
  if (status !== null && status !== '200') problems.push(`the PATCH answered ${status}`);
  const stored = await storedNow();
  const touched = unitsTouched(each.markdown, stored);
  if (touched > each.units) problems.push(`${touched} units touched`);
  const shown = await page.evaluate(canonical, { html, fromEditor: true });
  const read = await page.evaluate(canonical, { html: readView(stored, kept), fromEditor: false });
  if (shown !== read) problems.push(`drawn otherwise: ${shown}\n  !== ${read}`);
  return problems.map((problem) => `${each.name}: ${problem} (stored ${JSON.stringify(stored)})`);
}

test('every document and edit of the review keeps its other lines and draws as the editor showed, and nothing edited sends nothing', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(FULL ? 3_600_000 : 900_000);
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  const created = await page.request.post('/api/v1/projects', {
    data: { key: KEY, name: 'Matrix', template: 'software', visibility: 'organisation' },
    headers: origin(page),
  });
  expect(created.ok()).toBe(true);
  // Each page in a window of its own, signed in as the same person: a background tab would not take focus.
  const storageState = await page.context().storageState();
  const contexts = await Promise.all(
    Array.from({ length: PAGES - 1 }, () =>
      browser.newContext({ storageState, ...(baseURL ? { baseURL } : {}) }),
    ),
  );
  const pages = [page, ...(await Promise.all(contexts.map((context) => context.newPage())))];
  await Promise.all(pages.slice(1).map((each) => each.goto('/')));
  const queue = [...cases];
  const problems: string[] = [];
  await Promise.all(
    pages.map(async (each) => {
      for (let next = queue.shift(); next; next = queue.shift())
        try {
          problems.push(...(await run(each, next)));
        } catch (error) {
          problems.push(`${next.name}: ${String(error).split('\n')[0]}`);
        }
    }),
  );
  await Promise.all(contexts.map((context) => context.close()));
  console.log(
    `description matrix: ${cases.length} cases, ${edited} with a place for their edit, ${problems.length} problems`,
  );
  expect(problems).toEqual([]);
  // The cases with a place for their edit: a change that stops edits from landing fails here.
  if (!FULL) expect(edited).toBe(91);
});
