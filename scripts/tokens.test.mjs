import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync('apps/web/src/styles/tokens.css', 'utf8');

function mockupTokens(file) {
  const html = readFileSync(`docs/design/beacon/${file}`, 'utf8');
  const style = html.match(/<div style="(--canvas:[^"]*)"/)[1];
  const pairs = style
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('--'));
  return Object.fromEntries(
    pairs.map((pair) => [
      pair.slice(0, pair.indexOf(':')),
      pair.slice(pair.indexOf(':') + 1).trim(),
    ]),
  );
}

function declarations(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `${selector} is missing`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    body
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith('--'))
      .map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)]),
  );
}

const same = (a, b) =>
  a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`${selector} matches ${file}`, () => {
    const actual = declarations(selector);
    for (const [name, value] of Object.entries(mockupTokens(file))) {
      if (name.startsWith('--face-')) continue;
      assert.ok(name in actual, `${name} is missing`);
      assert.ok(same(actual[name], value), `${name} should be ${value}, is ${actual[name]}`);
    }
  });
}

test('the font tokens exist', () => {
  for (const name of ['--font-sans', '--font-mono', '--font-display'])
    assert.ok(css.includes(`${name}:`));
});

test('no colour literal outside tokens.css', () => {
  const literal = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b|\b(?:rgba?|hsla?)\(/i;
  const found = readdirSync('apps/web/src', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) => path !== 'apps/web/src/styles/tokens.css')
    .filter((path) => literal.test(readFileSync(path, 'utf8')));
  assert.deepEqual(found, []);
});

const faces = ['anna', 'piotr', 'jan', 'tom']; // the people drawings; the customer drawing is not a person's face

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`face tokens in ${selector} match ${file}`, () => {
    const actual = declarations(selector);
    const mockup = mockupTokens(file);
    faces.forEach((name, index) => {
      for (const part of ['', '-ink', '-shade']) {
        const expected = mockup[`--face-${name}${part}`];
        const token = `--face-${index + 1}${part}`;
        if (expected === undefined)
          assert.ok(!(token in actual), `${token} has no value in the mockup`);
        else
          assert.ok(
            token in actual && same(actual[token], expected),
            `${token} should be ${expected}, is ${actual[token]}`,
          );
      }
    });
    assert.ok(
      !Object.keys(actual).some((name) => name.startsWith('--face-5')),
      'there is no fifth face',
    );
  });
}
