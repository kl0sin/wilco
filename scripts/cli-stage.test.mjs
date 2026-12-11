import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// scripts/cli-stage.mjs against a fake `npm` first on PATH: it stages with `npm stage publish` only, ends green with a note when the version is staged already, and keeps every other failure red. The fake answers as npm 11.19.1 prints a registry error (npm-registry-fetch: `code E<status>`, then `<status> <text> - POST <registry>/-/stage/package/<name>`).

const SCRIPT = resolve('scripts/cli-stage.mjs');
const STAGE = 'POST https://registry.npmjs.org/-/stage/package/@kl0sin%2fwilco';
const NOTE =
  '@kl0sin/wilco 0.2.0 is already staged and waits for approval: npmjs.com → the package → Staged Packages → Approve (2FA).';

function stage(stderr, exit) {
  const dir = mkdtempSync(join(tmpdir(), 'cli-stage-'));
  const bin = join(dir, 'bin');
  spawnSync('mkdir', [bin]);
  writeFileSync(
    join(bin, 'npm'),
    `#!/bin/sh\necho "$@" > "${dir}/args"\nprintf '%s\\n' "$FAKE_ERR" >&2\nexit ${exit}\n`,
  );
  chmodSync(join(bin, 'npm'), 0o755);
  writeFileSync(join(dir, 'package.json'), '{"name":"@kl0sin/wilco","version":"0.2.0"}');
  const summary = join(dir, 'summary');
  writeFileSync(summary, '');
  const run = spawnSync(process.execPath, [SCRIPT], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      FAKE_ERR: stderr,
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  return {
    status: run.status,
    out: run.stdout + run.stderr,
    args: readFileSync(join(dir, 'args'), 'utf8').trim(),
    summary: readFileSync(summary, 'utf8'),
  };
}

test('stages with `npm stage publish` and passes on success', () => {
  const run = stage('', 0);
  assert.equal(run.status, 0);
  assert.equal(run.args, 'stage publish');
  assert.doesNotMatch(run.out, /::notice::/);
});

test('a version staged already ends green, with a notice and a line in the summary', () => {
  const run = stage(`npm error code E409\nnpm error 409 Conflict - ${STAGE}`, 1);
  assert.equal(run.status, 0);
  assert.match(run.out, new RegExp(`::notice::${NOTE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.equal(run.summary, `${NOTE}\n`);
});

test('any other failure stays red with its output and code', () => {
  for (const err of [
    `npm error code E403\nnpm error 403 Forbidden - ${STAGE} - You do not have permission to publish "@kl0sin/wilco".`,
    'npm error code E409\nnpm error 409 Conflict - GET https://registry.npmjs.org/@kl0sin%2fwilco',
    'npm error code ENEEDAUTH',
  ]) {
    const run = stage(err, 7);
    assert.equal(run.status, 7, err);
    assert.match(run.out, /npm error code/);
    assert.doesNotMatch(run.out, /::notice::/);
    assert.equal(run.summary, '');
  }
});
