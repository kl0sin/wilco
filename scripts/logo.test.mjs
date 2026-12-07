import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOCKUP, MARK, png, text } from './logo.mjs';

// The logo is drawn in one place (scripts/logo.mjs) and the app's mark holds the same path: a change to one without the other, or without running the script, fails here.

test('the app draws the mark with the path the logo files are made from', () => {
  const component = readFileSync('apps/web/src/app/ui/atoms/mark.ts', 'utf8');
  const paths = [...component.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(paths.length > 0);
  assert.deepEqual([...new Set(paths)], [MARK]);
});

test('the committed favicon and README files are what scripts/logo.mjs writes', () => {
  for (const [path, body] of Object.entries(text))
    assert.equal(readFileSync(path, 'utf8'), body, path);
});

test('each committed PNG is there at the size the script draws it', () => {
  for (const [path, body] of Object.entries(png)) {
    const file = readFileSync(path);
    const [, width, height] = body.match(/width="(\d+)" height="(\d+)"/);
    assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], [+width, +height], path);
  }
});

test('the web manifest names icons that exist', () => {
  const manifest = JSON.parse(readFileSync('apps/web/public/manifest.webmanifest', 'utf8'));
  for (const icon of manifest.icons) {
    const file = readFileSync(`apps/web/public/${icon.src}`);
    assert.equal(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, icon.sizes);
  }
});

test("the README lockups use the app's lockup tokens", () => {
  const tokens = readFileSync('apps/web/src/styles/tokens.css', 'utf8');
  const [, a, b] = tokens.match(/--lockup-mark: calc\(1em \* (\d+) \/ (\d+)\);/);
  const [, gap] = tokens.match(/--lockup-gap: ([\d.]+)em;/);
  assert.deepEqual([LOCKUP.mark, LOCKUP.gap], [a / b, +gap]);
});
