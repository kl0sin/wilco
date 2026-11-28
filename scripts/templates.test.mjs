// The new-project page describes the API's project templates with its own copy (apps/web/src/app/projects/templates.ts), translated; this test keeps the copy in step with apps/api/src/projects/templates, by name, palette token and icon.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

// The web copy wraps its words for translation; English is the source language, so the words are the template literal itself.
globalThis.$localize = (strings, ...values) => String.raw({ raw: strings }, ...values);
// Copied as .mts: the web package does not say it is ESM, and Node warns about a typeless .ts it has to reparse. Its only import is a type, which Node strips.
const copy = join(mkdtempSync(join(tmpdir(), 'wilco-templates-')), 'templates.mts');
copyFileSync(new URL('../apps/web/src/app/projects/templates.ts', import.meta.url), copy);
const { TEMPLATES, TEMPLATE_NAMES } = await import(pathToFileURL(copy).href);
const api = {
  software: (await import('../apps/api/src/projects/templates/software.ts')).software,
  simple: (await import('../apps/api/src/projects/templates/simple.ts')).simple,
  ideas: (await import('../apps/api/src/projects/templates/ideas.ts')).ideas,
};

/** Statuses the page leaves out on purpose: Reopened is a side state, and the new-project mockup draws the flow without it. */
const LEFT_OUT = ['Reopened'];

test('the page offers exactly the templates the API knows', () => {
  assert.deepEqual([...TEMPLATE_NAMES].sort(), Object.keys(api).sort());
});

test('each template on the page shows the API template’s statuses and types, in order', () => {
  for (const name of TEMPLATE_NAMES) {
    const web = TEMPLATES[name];
    assert.deepEqual(
      web.statuses.map(({ name, color }) => ({ name, color })),
      api[name].statuses
        .filter((status) => !LEFT_OUT.includes(status.name))
        .map(({ name, color }) => ({ name, color })),
      `${name} statuses`,
    );
    assert.deepEqual(
      web.types.map(({ name, icon }) => ({ name, icon })),
      api[name].types.map(({ name, icon }) => ({ name, icon })),
      `${name} types`,
    );
  }
});

test('the Ideas template names its five stages and the idea glyph on the page as the API makes them', () => {
  assert.deepEqual(
    TEMPLATES.ideas.statuses.map(({ name, color }) => ({ name, color })),
    [
      { name: 'New, waiting to be looked at', color: 'st-todo' },
      { name: 'Being worked out', color: 'st-review' },
      { name: 'Being built', color: 'st-progress' },
      { name: 'Shipped', color: 'st-done' },
      { name: 'Not doing', color: 'st-closed' },
    ],
  );
  assert.deepEqual(TEMPLATES.ideas.types, [{ name: 'Idea', icon: 'idea' }]);
  assert.deepEqual(
    api.ideas.statuses.map(({ category }) => category),
    ['todo', 'todo', 'in_progress', 'done', 'done'],
  );
});
