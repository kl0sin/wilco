import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Settings › Code's example (settings/code-example.ts) draws an issue's Code rows with the issue page's own markup and styles, which it borrows (code-section.html, code-section.css, code-commits.css): a class the issue page renames would leave the example unstyled without a word. This fails first.
const read = (path) => readFileSync(`apps/web/src/app/${path}`, 'utf8');
const classes = (text) =>
  new Set([...text.matchAll(/\bclass="([^"]*)"/g)].flatMap(([, list]) => list.split(/\s+/)));
const SHEETS = ['code/code-section.css', 'code/code-commits.css'];
/** Markup only, on the issue page too: a pull request's box and the arrow between its branches. */
const UNSTYLED = ['pr', 'to'];

test('the code example uses the issue page’s own code classes, each styled one still with its rule there', () => {
  const example = read('settings/code-example.ts');
  const page = classes(read('code/code-section.html'));
  const css = SHEETS.map(read).join('');
  for (const sheet of SHEETS)
    assert.ok(example.includes(`'../${sheet}'`), `the example takes ${sheet}`);
  const used = [...classes(example)].filter((name) => name && !name.startsWith('wl-'));
  assert.ok(used.length > 10, `${used.length} classes`);
  for (const name of used) {
    assert.ok(page.has(name), `.${name} is not in the issue page's code-section.html`);
    if (!UNSTYLED.includes(name))
      assert.match(css, new RegExp(String.raw`\.${name}(?![\w-])`), `.${name} has no rule`);
  }
});

// A class renamed in one sheet only (`.fold` and `.branch-state` have rules in both) leaves the other sheet's rule for the old name, and the renamed rule names a class no markup has: the second fails here.
test('every class the two code sheets style is in the issue page’s markup', () => {
  const markup = read('code/code-section.html');
  const page = new Set([
    ...classes(markup),
    ...[...markup.matchAll(/\[class\.([\w-]+)\]/g)].map(([, name]) => name),
  ]);
  for (const sheet of SHEETS) {
    const selectors = [
      ...read(sheet)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .matchAll(/([^{};]+)\{/g),
    ];
    const styled = selectors.flatMap(([, selector]) =>
      [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(([, name]) => name),
    );
    assert.ok(styled.length > 10, `${sheet}: ${styled.length} classes`);
    for (const name of styled)
      assert.ok(page.has(name), `${sheet} styles .${name}, which code-section.html does not have`);
  }
});
