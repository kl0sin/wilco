import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The CLI's publishing workflow may only stage a version on npm, through trusted publishing (CLI design, decision 12). npmjs.com's Trusted Publisher with "Allow npm publish" off is the guard on the registry; this is the guard in the repository, so a change that would publish, or widen what the job may do, fails here first. Read as text: the root has no YAML parser, and the file is small and plain.

const PATH = '.github/workflows/cli-publish.yml';
const lines = readFileSync(PATH, 'utf8')
  .split('\n')
  .filter((line) => !/^\s*#/.test(line));
const text = lines.join('\n');

/** The shell the steps run: one-line `run:` values and the indented lines under `run: |`. */
function runs() {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const match = /^\s*(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    const [, rest] = match;
    if (!/^[|>]/.test(rest)) {
      out.push(rest);
      continue;
    }
    // The block is every line indented further than the `run` key.
    const key = lines[i].indexOf('run:');
    while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].search(/\S/) > key))
      out.push(lines[++i]);
  }
  return out.join('\n');
}

test('the workflow only stages: through scripts/cli-stage.mjs (`npm stage publish`), never a plain publish', () => {
  const shell = runs();
  assert.match(
    shell,
    /^\s*node \.\.\/\.\.\/scripts\/cli-stage\.mjs$/m,
    'the stage script is not run',
  );
  const publishes = [...shell.matchAll(/\b(?:p?npm|yarn|npx)\b[^\n;&|]*?\bpublish\b/g)].map(
    (m) => m[0],
  );
  for (const each of publishes)
    assert.match(each, /^npm stage publish$/, `a plain publish: ${each}`);
  assert.doesNotMatch(text, /uses:.*publish/i, 'a publishing action');
});

test('no npm token or secret: trusted publishing needs none', () => {
  assert.doesNotMatch(text, /NPM_TOKEN|NODE_AUTH_TOKEN|secrets\./);
});

test('permissions grant contents: read and id-token: write, nothing more', () => {
  const allowed = new Set(['contents: read', 'id-token: write']);
  let blocks = 0;
  for (let i = 0; i < lines.length; i++) {
    const match = /^(\s*)permissions:\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    blocks++;
    assert.equal(match[2], '', `permissions given as one value: ${match[2]}`);
    while (i + 1 < lines.length && lines[i + 1].search(/\S/) > match[1].length) {
      const grant = lines[++i].trim().replace(/\s+/g, ' ');
      assert.ok(allowed.has(grant), `permission not allowed: ${grant}`);
    }
  }
  assert.ok(blocks > 0, 'no permissions block');
});

test('the job pins npm 11.15.0 or later (staged publishing)', () => {
  const pins = [...runs().matchAll(/npm (?:install|i) -g npm@(\d+)\.(\d+)\.(\d+)\b/g)];
  assert.equal(pins.length, 1, 'npm is not pinned to one exact version');
  const [major, minor] = pins[0].slice(1).map(Number);
  assert.ok(major > 11 || (major === 11 && minor >= 15), `npm ${pins[0][0]} is below 11.15.0`);
});

test('the id-token job keeps no cache, installs only the CLI, and refuses a tag off main', () => {
  assert.doesNotMatch(text, /^\s*cache:/m, 'a cache in a job that holds id-token: write');
  assert.doesNotMatch(text, /actions\/cache@/, 'a cache in a job that holds id-token: write');
  const installs = [...runs().matchAll(/pnpm install\b[^\n]*/g)].map((m) => m[0]);
  assert.ok(installs.length > 0, 'no install');
  for (const each of installs) assert.match(each, /--filter \.\/packages\/cli\.\.\.(\s|$)/, each);
  assert.match(text, /fetch-depth: 0/);
  assert.match(runs(), /git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/);
});
