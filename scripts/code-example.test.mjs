import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Settings › Code's example (settings/code-example.ts) draws an issue's Code rows with the issue page's own markup and styles, which it borrows (code-section.html, code-section.css, code-commits.css): a class the issue page renames would leave the example unstyled without a word. This fails first.
const read = (path) => readFileSync(`apps/web/src/app/${path}`, 'utf8');
const classes = (text) =>
  new Set([...text.matchAll(/\bclass="([^"]*)"/g)].flatMap(([, list]) => list.split(/\s+/)));
/** Markup only, on the issue page too: a pull request's box and the arrow between its branches. */
const UNSTYLED = ['pr', 'to'];

test('the code example uses the issue page’s own code classes, each styled one still with its rule there', () => {
  const example = read('settings/code-example.ts');
  const page = classes(read('code/code-section.html'));
  const css = read('code/code-section.css') + read('code/code-commits.css');
  for (const sheet of ['../code/code-section.css', '../code/code-commits.css'])
    assert.ok(example.includes(`'${sheet}'`), `the example takes ${sheet}`);
  const used = [...classes(example)].filter((name) => name && !name.startsWith('wl-'));
  assert.ok(used.length > 10, `${used.length} classes`);
  for (const name of used) {
    assert.ok(page.has(name), `.${name} is not in the issue page's code-section.html`);
    if (!UNSTYLED.includes(name))
      assert.match(css, new RegExp(String.raw`\.${name}(?![\w-])`), `.${name} has no rule`);
  }
});
