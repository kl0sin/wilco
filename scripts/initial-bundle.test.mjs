import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CLICK_MARKER,
  CODE_MARKER,
  checkInitialBundle,
  COMMAND_MARKER,
  EDITOR_MARKER,
  EPIC_MARKER,
  FOR_YOU_MARKER,
  IDEAS_MARKER,
  IDEA_SECTIONS_MARKER,
  LINKS_MARKER,
  MARKER,
  MENTION_PICKER_MARKER,
  EDITOR_HOST_MARKER,
  PREVIEW_MARKER,
  ZOD_MARKER,
} from './initial-bundle.mjs';

// A fake browser output folder: { 'main-X.js': '...', 'chunk-Y.js': '...' }, with the epic section, the Ideas page, the idea's sections and the issue preview each in a chunk of its own unless the files name chunk-E.js, chunk-I.js, chunk-S.js or chunk-P.js.
function build(files) {
  const dir = mkdtempSync(join(tmpdir(), 'wilco-bundle-'));
  for (const [name, text] of Object.entries({
    'chunk-E.js': EPIC_MARKER,
    'chunk-I.js': IDEAS_MARKER,
    'chunk-S.js': IDEA_SECTIONS_MARKER,
    'chunk-P.js': PREVIEW_MARKER,
    'chunk-C.js': CLICK_MARKER,
    'chunk-Y.js': FOR_YOU_MARKER,
    'chunk-M.js': EDITOR_HOST_MARKER + MENTION_PICKER_MARKER,
    'chunk-K.js': CODE_MARKER,
    ...files,
  }))
    writeFileSync(join(dir, name), text);
  return dir;
}

test('the marker is still in the MCP schemas, so the check follows them', () => {
  assert.ok(readFileSync('packages/contracts/src/mcp.ts', 'utf8').includes(MARKER));
});

// Every marker in a lazy chunk: what a sound build looks like.
const LAZY = `x${MARKER}y${ZOD_MARKER}z${EDITOR_MARKER}w${COMMAND_MARKER}v${LINKS_MARKER}`;

test('passes when the marker is only in a lazy chunk', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY });
  assert.equal(checkInitialBundle(dir), null);
});

test('fails when the marker is in main', () => {
  const dir = build({
    'main-A.js': `x${MARKER}y`,
    'chunk-B.js': ZOD_MARKER + EDITOR_MARKER + COMMAND_MARKER + LINKS_MARKER,
  });
  assert.match(checkInitialBundle(dir), /contracts index is in the initial bundle/);
  assert.match(checkInitialBundle(dir), /add a subpath export/);
});

test('fails when the marker is in no chunk, so it cannot pass vacuously', () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': ZOD_MARKER + EDITOR_MARKER + COMMAND_MARKER + LINKS_MARKER,
  });
  assert.match(checkInitialBundle(dir), /is in no chunk/);
});

test('fails when zod is in main, so a schema parsed eagerly cannot bring it back (about 50 kB)', () => {
  const dir = build({ 'main-A.js': `shell${ZOD_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /zod is in the initial bundle/);
});

test('fails when zod is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': `x${MARKER}y${EDITOR_MARKER}${COMMAND_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /\$ZodType is in no chunk/);
});

test('fails when no main-*.js exists, so a renamed initial chunk cannot pass vacuously', () => {
  const dir = build({ 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /no main-\*\.js/);
});

test('fails when the folder is missing', () => {
  assert.match(checkInitialBundle(join(tmpdir(), 'wilco-no-such-dir')), /no main-\*\.js/);
});

test('fails when the description editor is in main, so an eager import of Tiptap cannot add some 500 kB', () => {
  const dir = build({ 'main-A.js': `shell${EDITOR_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /description editor is in the initial bundle/);
});

test('fails when the description editor is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': `x${MARKER}y${ZOD_MARKER}${COMMAND_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /ProseMirror-hideselection is in no chunk/);
});

test('fails when the command menu is in main, so an eager import of the menu cannot bring it back', () => {
  const dir = build({ 'main-A.js': `shell${COMMAND_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /command menu is in the initial bundle/);
});

test('fails when the command menu is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': `x${MARKER}y${ZOD_MARKER}${EDITOR_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /wl-command-menu is in no chunk/);
});

test('fails when the links section is in main, so an eager import of the issue page’s parts cannot bring it there', () => {
  const dir = build({ 'main-A.js': `shell${LINKS_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /links section is in the initial bundle/);
});

test('fails when the links marker is in no chunk, so it cannot pass vacuously', () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': `x${MARKER}y${ZOD_MARKER}${EDITOR_MARKER}${COMMAND_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /wl-links-section is in no chunk/);
});

test('fails when the Code section is in main or in the issue page’s own chunk', () => {
  const inMain = build({ 'main-A.js': `shell${CODE_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(inMain), /Code section is in the initial bundle/);
  const shared = build({
    'main-A.js': 'shell',
    'chunk-B.js': LAZY,
    'chunk-K.js': `x${CODE_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(shared), /Code section is in the issue page's own chunk/);
});

test('fails when the epic section is in main', () => {
  const dir = build({ 'main-A.js': `shell${EPIC_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /epic section is in the initial bundle/);
});

test("fails when the epic section shares the issue page's chunk, so a standard issue's page would carry it", () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': LAZY,
    'chunk-E.js': `x${EPIC_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /epic section is in the issue page's own chunk/);
});

test('fails when the epic section is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-E.js': 'other' });
  assert.match(checkInitialBundle(dir), /wl-epic-section is in no chunk/);
});

test('fails when the Ideas page is in main, so an eager import of the board cannot bring it there', () => {
  const dir = build({ 'main-A.js': `shell${IDEAS_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /Ideas page is in the initial bundle/);
});

test('fails when the Ideas page is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-I.js': 'other' });
  assert.match(checkInitialBundle(dir), /wl-ideas-page is in no chunk/);
});

test('fails when For you is in main, so an eager import of its page cannot bring it there', () => {
  const dir = build({ 'main-A.js': `shell${FOR_YOU_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /For you is in the initial bundle/);
});

test('fails when For you is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-Y.js': 'other' });
  assert.match(checkInitialBundle(dir), /wl-for-you is in no chunk/);
});

test("fails when the idea's sections are in main", () => {
  const dir = build({ 'main-A.js': `shell${IDEA_SECTIONS_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /idea's sections are in the initial bundle/);
});

test("fails when the idea's sections share the issue page's chunk, so a delivery project's page would carry them", () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': LAZY,
    'chunk-S.js': `x${IDEA_SECTIONS_MARKER}${LINKS_MARKER}`,
  });
  assert.match(checkInitialBundle(dir), /idea's sections are in the issue page's own chunk/);
});

test("fails when the idea's sections are in no chunk, so their marker cannot pass vacuously", () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-S.js': 'nothing' });
  assert.match(checkInitialBundle(dir), /wl-idea-sections is in no chunk/);
});

test('fails when the issue preview is in main, so a view that names it outside its @defer cannot bring it there', () => {
  const dir = build({ 'main-A.js': `shell${PREVIEW_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /issue preview is in the initial bundle/);
});

test('fails when the issue preview is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-P.js': 'other' });
  assert.match(checkInitialBundle(dir), /wl-issue-preview is in no chunk/);
});

test('fails when the click setting is in main, so the shell never reads it', () => {
  const dir = build({ 'main-A.js': `shell${CLICK_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /click setting is in the initial bundle/);
});

test('fails when the @ picker is in main', () => {
  const dir = build({ 'main-A.js': `shell${MENTION_PICKER_MARKER}`, 'chunk-B.js': LAZY });
  assert.match(checkInitialBundle(dir), /@ picker is in the initial bundle/);
});

test("fails when the @ picker is in a chunk without the description editor, such as a view's", () => {
  const dir = build({
    'main-A.js': 'shell',
    'chunk-B.js': LAZY + MENTION_PICKER_MARKER,
  });
  assert.match(checkInitialBundle(dir), /outside the description editor's chunk/);
});

test('fails when the @ picker is in no chunk, so its marker cannot pass vacuously', () => {
  const dir = build({ 'main-A.js': 'shell', 'chunk-B.js': LAZY, 'chunk-M.js': EDITOR_HOST_MARKER });
  assert.match(
    checkInitialBundle(dir),
    new RegExp(`marker ${MENTION_PICKER_MARKER} is in no chunk`),
  );
});
