import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  choose,
  docsOf,
  htmlCategories,
  lockImporters,
  pick,
  references,
  root,
} from './affected.mjs';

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

// A lockfile as pnpm writes it (two documents: pnpm's own, then the workspace's), cut to a root, the API, the web app and the contracts they both link.
const LOCK = `---
lockfileVersion: '9.0'

importers:

  .:
    packageManagerDependencies:
      pnpm:
        specifier: 12.4.1
        version: 12.4.1

snapshots:

  pnpm@12.4.1: {}

---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    devDependencies:
      prettier:
        specifier: 3.10.1
        version: 3.10.1

  apps/api:
    dependencies:
      '@wilco/contracts':
        specifier: workspace:*
        version: link:../../packages/contracts
      nodemailer:
        specifier: 10.6.7
        version: 10.6.7

  apps/web:
    dependencies:
      '@angular/core':
        specifier: 22.3.0
        version: 22.3.0(rxjs@7.8.2)
      '@wilco/contracts':
        specifier: workspace:*
        version: link:../../packages/contracts

  packages/contracts:
    dependencies:
      zod:
        specifier: 4.1.0
        version: 4.1.0

packages:

  '@angular/core@22.3.0':
    resolution: {integrity: sha512-a}

  nodemailer@10.6.7:
    resolution: {integrity: sha512-b}

  prettier@3.10.1:
    resolution: {integrity: sha512-c}

  rxjs@7.8.2:
    resolution: {integrity: sha512-d}

  tslib@2.9.1:
    resolution: {integrity: sha512-e}

  zod@4.1.0:
    resolution: {integrity: sha512-f}

snapshots:

  '@angular/core@22.3.0(rxjs@7.8.2)':
    dependencies:
      rxjs: 7.8.2
      tslib: 2.9.1

  nodemailer@10.6.7: {}

  prettier@3.10.1: {}

  rxjs@7.8.2:
    dependencies:
      tslib: 2.9.1

  tslib@2.9.1: {}

  zod@4.1.0: {}
`;

test('a lockfile change counts for the importers whose packages it changes, through what they depend on and link', () => {
  assert.deepEqual(lockImporters(LOCK, LOCK), []);
  // A version the API alone uses.
  assert.deepEqual(lockImporters(LOCK, LOCK.replaceAll('10.6.7', '10.7.0')), ['apps/api']);
  // A package the API alone gains, written right after one the web app reaches.
  const commander = LOCK.replace(
    '        version: 10.6.7\n',
    '        version: 10.6.7\n      commander:\n        specifier: 14.0.0\n        version: 14.0.0\n',
  )
    .replace(
      '  nodemailer@10.6.7:\n    resolution',
      '  commander@14.0.0:\n    resolution: {integrity: sha512-g}\n\n  nodemailer@10.6.7:\n    resolution',
    )
    .replace('  nodemailer@10.6.7: {}', '  commander@14.0.0: {}\n\n  nodemailer@10.6.7: {}');
  assert.deepEqual(lockImporters(LOCK, commander), ['apps/api']);
  // A version the web app uses only through other packages: tslib under rxjs, which @angular/core depends on.
  assert.deepEqual(
    lockImporters(
      LOCK,
      LOCK.replace(
        '    dependencies:\n      tslib: 2.9.1\n\n  tslib',
        '    dependencies:\n      tslib: 2.9.2\n\n  tslib',
      ).replace('  zod@4.1.0: {}', '  tslib@2.9.2: {}\n\n  zod@4.1.0: {}'),
    ),
    ['apps/web'],
  );
  // The same version of a package the web app reaches, its resolution changed.
  assert.deepEqual(lockImporters(LOCK, LOCK.replace('sha512-e}', 'sha512-x}')), ['apps/web']);
  // The contracts' own package: everything that links them.
  assert.deepEqual(lockImporters(LOCK, LOCK.replaceAll('4.1.0', '4.2.0')), [
    'apps/api',
    'apps/web',
    'packages/contracts',
  ]);
});

test('a lockfile change outside what an importer resolves counts as the root', () => {
  const root = (after, before = LOCK) => assert.deepEqual(lockImporters(before, after), ['.']);
  // An importer added or taken away: the image builds every workspace.
  root(
    LOCK.replace(
      '\npackages:\n',
      '  packages/cli:\n    dependencies:\n      zod:\n        specifier: 4.1.0\n        version: 4.1.0\n\npackages:\n',
    ),
  );
  root(LOCK.replace(/ {2}apps\/api:\n(?: {4}.*\n)*\n/, ''));
  // pnpm itself, the settings, an override, a patch, a catalog, the workspace's lockfileVersion, a section not known yet.
  root(LOCK.replaceAll('12.4.1', '12.4.2'));
  root(LOCK.replace('autoInstallPeers: true', 'autoInstallPeers: false'));
  const before = (section) =>
    LOCK.replace(
      '\nimporters:\n\n  .:\n    devDep',
      `\n${section}\nimporters:\n\n  .:\n    devDep`,
    );
  root(before('overrides:\n  tslib: 2.9.1\n'));
  root(
    before('patchedDependencies:\n  tslib@2.9.1:\n    hash: abc\n    path: patches/tslib.patch\n'),
  );
  root(before('catalogs:\n  default:\n    zod:\n      specifier: 4.1.0\n      version: 4.1.0\n'));
  root(before('somethingNew: true\n'));
  root(
    LOCK.replace(
      "---\nlockfileVersion: '9.0'\n\nsettings",
      "---\nlockfileVersion: '9.1'\n\nsettings",
    ),
  );
  // A lockfile not read, on one side or on both.
  root('');
  root('not a lockfile\n', 'not a lockfile\n');
});

test('a lockfile change runs what the package.json of each importer it changes runs', () => {
  const run = (lock) => {
    const choice = choose(['pnpm-lock.yaml'], { lock });
    return [choice.look, choice.flows, choice.api];
  };
  assert.deepEqual(run([]), [[], [], []]);
  assert.deepEqual(run(['packages/cli']), [[], [], ['test/cli.e2e-spec.ts']]);
  assert.deepEqual(run(['apps/api']), [[], '*', '*']);
  assert.deepEqual(run(['apps/web']), ['*', '*', []]);
  assert.deepEqual(run(['e2e']), ['*', '*', []]);
  // The root is every workspace package: the whole styleguide, every flow, every API spec (the CLI's too).
  assert.deepEqual(run(['.']), ['*', '*', '*']);
  // pnpm's own files, which the image copies to install: every category and every flow.
  for (const file of ['pnpm-workspace.yaml', '.npmrc']) {
    const choice = choose([file]);
    assert.deepEqual([choice.look, choice.flows], ['*', '*'], file);
  }
});
