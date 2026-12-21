import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { choose, docsOf, htmlCategories, pick, references, root } from './affected.mjs';

const looks = JSON.parse(
  readFileSync(join(root, 'apps/web/src/app/styleguide/covers.json'), 'utf8'),
);
const flowMap = JSON.parse(readFileSync(join(root, 'e2e/flows/covers.json'), 'utf8'));
const lists = (map) =>
  Object.entries(map).filter(([key, value]) => key !== '//' && Array.isArray(value));
const folders = readdirSync(join(root, 'apps/web/src/app'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `apps/web/src/app/${entry.name}/`);

test('every styleguide part file has its own categories', () => {
  const frame = ['styleguide.ts', 'styleguide.routes.ts', 'pretend-server.ts'];
  for (const file of readdirSync(join(root, 'apps/web/src/app/styleguide')))
    if (file.endsWith('.ts') && !file.endsWith('.spec.ts') && !frame.includes(file))
      assert.ok(
        `apps/web/src/app/styleguide/${file}` in looks,
        `${file} is not in styleguide/covers.json`,
      );
});

test('every folder of the web app is in both maps (ui/ flows go by who imports them)', () => {
  for (const folder of folders) {
    assert.ok(folder in looks, `${folder} is not in styleguide/covers.json`);
    if (!folder.endsWith('/ui/'))
      assert.ok(folder in flowMap, `${folder} is not in e2e/flows/covers.json`);
  }
});

test('the maps name only categories and flows that exist', () => {
  const html = readFileSync(join(root, 'apps/web/src/app/styleguide/styleguide.html'), 'utf8');
  for (const [key, categories] of lists(looks))
    for (const category of categories) {
      assert.ok(
        existsSync(join(root, 'e2e/styleguide', category)),
        `${key}: no e2e/styleguide/${category}/`,
      );
      assert.ok(
        html.includes(`@case ('${category}')`),
        `${key}: no @case ('${category}') in styleguide.html`,
      );
    }
  const flows = readdirSync(join(root, 'e2e/flows')).filter((f) => f.endsWith('.spec.ts'));
  for (const [key, names] of lists(flowMap))
    for (const name of names)
      assert.ok(
        flows.some((f) =>
          name.endsWith('*') ? f.startsWith(name.slice(0, -1)) : f === `${name}.spec.ts`,
        ),
        `${key}: no flow ${name}`,
      );
});

// A part shows what it imports: every file it reaches must be mapped at least to the part's own categories.
test('every file a part reaches through its imports runs that part’s categories', () => {
  for (const [part, categories] of lists(looks)) {
    if (!part.endsWith('.ts')) continue;
    const seen = new Set([part]);
    for (const file of seen) for (const next of references(file)) seen.add(next);
    for (const file of seen) {
      const mapped = pick(looks, file);
      if (mapped === '*') continue;
      for (const category of categories)
        assert.ok(
          mapped?.includes(category),
          `${part} reaches ${file}, which does not run ${category}`,
        );
    }
  }
});

test('a web component runs its category and the flows about its screen', () => {
  const choice = choose(['apps/web/src/app/for-you/desk-row.ts']);
  assert.deepEqual(choice.look, ['for-you']);
  assert.deepEqual(choice.flows, [
    'flows/customer-requests.spec.ts',
    'flows/following.spec.ts',
    'flows/foot-line.spec.ts',
    'flows/for-you.spec.ts',
  ]);
  assert.deepEqual(choice.api, []);
});

test('an API service runs its folder’s e2e specs and flows, and no styleguide', () => {
  const choice = choose(['apps/api/src/code/releases.service.ts']);
  assert.deepEqual(choice.look, []);
  assert.deepEqual(choice.flows, [
    'flows/code.spec.ts',
    'flows/code-rules.spec.ts',
    'flows/release-customers.spec.ts',
    'flows/releases.spec.ts',
  ]);
  assert.deepEqual(choice.api, [
    'test/code-leaks.e2e-spec.ts',
    'test/code-rules.e2e-spec.ts',
    'test/code.e2e-spec.ts',
    'test/environments.e2e-spec.ts',
    'test/releases-leaks.e2e-spec.ts',
    'test/releases-races.e2e-spec.ts',
    'test/releases.e2e-spec.ts',
  ]);
  assert.equal(choose(['apps/api/src/db/migrations/x.ts']).api, '*');
});

test('a shared ui atom runs every category and the flows of the screens that use it', () => {
  const choice = choose(['apps/web/src/app/ui/atoms/sprint-meter.ts']);
  assert.equal(choice.look, '*');
  assert.ok(choice.flows.includes('flows/backlog.spec.ts'));
  assert.ok(!choice.flows.includes('flows/connect.spec.ts'));
  assert.equal(choose(['apps/web/src/app/ui/atoms/button.ts']).flows, '*');
});

test('docs, unit tests and a flow file run only what they are', () => {
  const choice = choose([
    'docs/x.md',
    'apps/web/src/app/issues/board.spec.ts',
    'e2e/flows/board.spec.ts',
  ]);
  assert.deepEqual(choice, {
    look: [],
    flows: ['flows/board.spec.ts'],
    api: [],
    docs: [],
    why: choice.why,
  });
  assert.deepEqual(choose(['e2e/styleguide/board/epics.spec.ts']).look, ['board', 'ideas']);
  assert.equal(choose(['docs/x.md'], { all: true }).flows, '*');
  // The guide ships in the image: a page of it runs Help's flow and API spec.
  const guide = choose(['docs/guide/plan/plan-and-ship-a-release.md']);
  assert.deepEqual(
    [guide.look, guide.flows, guide.api],
    [[], ['flows/help.spec.ts'], ['test/help.e2e-spec.ts']],
  );
});

test('the CLI runs its end-to-end spec, and no flow or styleguide', () => {
  const choice = choose(['packages/cli/src/commands.ts', 'packages/cli/package.json']);
  assert.deepEqual([choice.look, choice.flows, choice.api], [[], [], ['test/cli.e2e-spec.ts']]);
  assert.deepEqual(choose(['packages/cli/src/format.spec.ts']).api, []);
});

test('a hunk of styleguide.html runs the @case it sits in; one outside every case, or none read, runs all', () => {
  const html = [
    '<h1>Styleguide</h1>',
    '@switch (category()) {',
    "  @case ('board') {",
    '    <app-board-parts />',
    '  }',
    "  @case ('code') {",
    '    <app-code-parts />',
    '  }',
    '}',
    '<footer></footer>',
  ].join('\n');
  assert.deepEqual(htmlCategories('@@ -4 +4 @@\n-a\n+b\n', html), ['board']);
  assert.deepEqual(htmlCategories('@@ -4,0 +4,4 @@\n', html).sort(), ['board', 'code']);
  assert.equal(htmlCategories('@@ -1 +1 @@\n', html), '*');
  assert.equal(htmlCategories('@@ -10 +10 @@\n', html), '*');
  assert.equal(htmlCategories('', html), '*');
});

test('a category another category reads a reference style from runs that one too', () => {
  assert.deepEqual(choose(['e2e/styleguide/controls/segmented-tabs.spec.ts']).look, [
    'controls',
    'ideas',
    'issue',
  ]);
  assert.deepEqual(choose(['e2e/styleguide/for-you/row.spec.ts']).look, ['for-you']);
});

test('a screen change names the docs that show it, less those the branch changes', () => {
  const docs = choose(['apps/web/src/app/people/people-page.ts']).docs;
  assert.ok(docs.includes('docs/guide/admin/manage-people.md'), docs.join(' '));
  assert.ok(docs.includes('docs/guide/images/people-list.png'), docs.join(' '));
  const map = { 'apps/web/src/app/people/': ['admin/manage-people.md', '../self-host/sign-in.md'] };
  assert.deepEqual(
    docsOf(['apps/web/src/app/people/x.ts', 'docs/guide/admin/manage-people.md'], map),
    ['docs/self-host/sign-in.md'],
  );
  assert.deepEqual(docsOf(['apps/web/src/app/ui/atoms/button.ts'], map), []);
});
