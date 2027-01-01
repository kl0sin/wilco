// The issue page's parts keep their narrow look under a 640 px window (`@media (width < 640px)`) and give a preview the same look by its frame's width (`@container frame (width < 640px)`), a copy of the media block (issue preview plan, task 1b.4, as review 1 of delivery 1 found it must be: the sheet's own width would switch the page at another window width). This keeps every copy equal to its media block, file by file and in order, so the two never drift apart.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const MEDIA = '@media (width < 640px)';
const FRAME = '@container frame (width < 640px)';

/** The bodies of every block `opener` starts in `text`, braces matched, whitespace collapsed. */
export function blocks(text, opener) {
  const found = [];
  for (let at = text.indexOf(opener); at !== -1; at = text.indexOf(opener, at + 1)) {
    const open = text.indexOf('{', at);
    let depth = 0;
    let end = open;
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}' && --depth === 0) break;
    }
    found.push(
      text
        .slice(open + 1, end)
        .replace(/\s+/g, ' ')
        .trim(),
    );
  }
  return found;
}

/** For each file holding a frame copy: null when its copies equal its media blocks, else why not. */
export function driftOf(text) {
  const media = blocks(text, MEDIA);
  const frame = blocks(text, FRAME);
  if (media.length !== frame.length)
    return `${media.length} media blocks, ${frame.length} frame copies`;
  const i = media.findIndex((body, n) => body !== frame[n]);
  return i === -1 ? null : `block ${i + 1} differs`;
}

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : /\.(ts|css)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
        ? [join(dir, entry.name)]
        : [],
  );

test('finds a copy that drifted from its media block, and one that is missing', () => {
  const same = `${MEDIA} { .a { gap: 4px; } } ${FRAME} {\n .a {\n gap: 4px;\n }\n }`;
  assert.equal(driftOf(same), null);
  assert.equal(driftOf(same.replace(/gap: 4px;\n/, 'gap: 6px;\n')), 'block 1 differs');
  assert.equal(driftOf(`${MEDIA} { .b {} } ${same}`), '2 media blocks, 1 frame copies');
});

test('every frame copy equals its media block, file by file', () => {
  const copies = files('apps/web/src').filter((file) => readFileSync(file, 'utf8').includes(FRAME));
  // The corrected list's parts as delivery 1b built them, and the Code section's commits (code and releases, delivery 2), and the files' strip (attachments, delivery B), and the share bar (release planning, delivery 2), and the issue skeleton's header (its own part for the style budget, 2026-12-13), and an idea's skeleton header (2026-12-13), and a request's targets line (Customer Service fix round, 2026-12-18), and the epic's Code card row and ⋯ (epic branch design, 2026-12-18), and an issue's key line with its epic (round 7): a file that loses its copy fails here instead of dropping out of the check.
  assert.equal(copies.length, 27, 'files with a frame copy');
  const drifted = copies
    .map((file) => [file, driftOf(readFileSync(file, 'utf8'))])
    .filter(([, why]) => why !== null);
  assert.deepEqual(drifted, []);
});
