import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// pnpm-workspace.yaml makes @tiptap/markdown use the app's marked (one copy, shared with the read view), outside the range the extension declares. That was decided once, with the description corpus green on the pair below. A Tiptap or marked upgrade that changes either side must decide again: run the corpus and update this pair, or drop the override when the range includes the app's version.
const ACCEPTED = { range: '^17.0.1', app: '18.2.1' };

/** Whether a version satisfies a caret or exact range (the only kinds these packages declare). */
export function satisfies(version, range) {
  const parse = (text) =>
    text
      .replace(/^[\^~=]/, '')
      .split('.')
      .map(Number);
  const [major, minor, patch] = parse(version);
  const [rMajor, rMinor, rPatch] = parse(range);
  if (!range.startsWith('^')) return major === rMajor && minor === rMinor && patch === rPatch;
  if (major !== rMajor) return false;
  return minor > rMinor || (minor === rMinor && patch >= rPatch);
}

test('the caret check reads ranges as npm does for these', () => {
  assert.equal(satisfies('17.2.0', '^17.0.1'), true);
  assert.equal(satisfies('18.2.1', '^17.0.1'), false);
  assert.equal(satisfies('18.2.1', '18.2.1'), true);
});

test('the marked the editor runs on is the app’s, inside the extension’s range or as accepted', () => {
  const range = JSON.parse(
    readFileSync('apps/web/node_modules/@tiptap/markdown/package.json', 'utf8'),
  ).dependencies.marked;
  const app = JSON.parse(readFileSync('apps/web/package.json', 'utf8')).dependencies.marked;
  const pair = { range, app };
  assert.ok(
    satisfies(app, range) || (range === ACCEPTED.range && app === ACCEPTED.app),
    `@tiptap/markdown declares marked ${range}, the app pins ${app}: run the description corpus and update ACCEPTED here (or drop the override in pnpm-workspace.yaml when the range includes the app's version). Found ${JSON.stringify(pair)}.`,
  );
});
