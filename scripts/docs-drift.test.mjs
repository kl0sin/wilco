// scripts/docs-drift.mjs on small fixtures: a git repository made in a temp folder, never the real docs (they change as the docs are fixed).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import {
  badPaths,
  commits,
  corpus,
  named,
  phrases,
  pinnedVersions,
  report,
  routePaths,
  said,
  stale,
  unreleased,
} from './docs-drift.mjs';

const root = mkdtempSync(join(tmpdir(), 'docs-drift-'));
after(() => rmSync(root, { recursive: true, force: true }));
const write = (files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
};
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const commit = (subject, files) => {
  write(files);
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', subject);
};

git('init', '-q');
commit('feat(web): The first screens', {
  'docs/guide/covers.json': JSON.stringify({
    'apps/web/src/app/people/': ['admin/manage-people.md', 'images/people-list.png'],
    'apps/web/src/app/people/members-page.ts': ['images/roles-members.png'],
  }),
  'docs/guide/images/people-list.png': 'a',
  'docs/guide/images/roles-members.png': 'a',
  'docs/guide/admin/manage-people.md':
    '# Manage people\n\nThe header says "Maja W. is here", and **Invite** opens the form. Open [People](/people).\n',
  'docs/self-host/install.md':
    'Run `git clone --branch v0.0.9` and `wilco:0.0.9`; 0.1.2 is an example.\n',
  'apps/web/src/app/people/people-page.ts': "$localize`${name}:name: is here`; 'Invite'\n",
  'apps/web/src/app/people/members-page.ts': '\n',
  'apps/web/src/app/app.routes.ts': "  { path: 'people', loadComponent: x },\n",
  'apps/api/src/db/migrations/0001_first.ts': 'sql`create table person (id int)`\n',
  'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n\n- People (`person`).\n\n## [0.1.0]\n',
});
git('tag', 'v0.1.0');
commit('feat(web): People say who is looking', {
  'apps/web/src/app/people/people-page.ts': "$localize`${name}:name: is looking`; 'Invite'\n",
  'apps/api/src/db/migrations/0002_live.ts': 'sql`create trigger live after insert on person`\n',
  'apps/api/src/db/migrations/0003_seen.ts': 'sql`alter table person add column seen int`\n',
  'CHANGELOG.md':
    '# Changelog\n\n## [Unreleased]\n\n- Who was last seen (`person`).\n\n## [0.1.0]\n',
});
commit('fix(web): The members list wraps', { 'apps/web/src/app/people/members-page.ts': 'x\n' });
commit('feat(scripts): A tool of the repository', { 'scripts/tool.mjs': 'x\n' });
commit('docs: Retake the members picture', { 'docs/guide/images/roles-members.png': 'b' });
commit('test(web): Not a change of the screen', {
  'apps/web/src/app/people/people-page.spec.ts': 'x',
});

test('commits are read newest first with their files', () => {
  const list = commits(root, 'v0.1.0');
  assert.deepEqual(
    list.map((c) => c.subject.replace(/^\S+ /, '')),
    [
      'test(web): Not a change of the screen',
      'docs: Retake the members picture',
      'feat(scripts): A tool of the repository',
      'fix(web): The members list wraps',
      'feat(web): People say who is looking',
    ],
  );
  assert.deepEqual(list[1].files, ['docs/guide/images/roles-members.png']);
});

test('a doc is stale when a feat or fix on its sources came after its own last change', () => {
  const map = {
    'apps/web/src/app/people/': ['admin/manage-people.md', 'images/people-list.png'],
    'apps/web/src/app/people/members-page.ts': ['images/roles-members.png'],
  };
  const list = [
    { sha: 'd', subject: 'd docs: retake', files: ['docs/guide/images/roles-members.png'] },
    { sha: 'c', subject: 'c fix(web): wrap', files: ['apps/web/src/app/people/members-page.ts'] },
    { sha: 'b', subject: 'b test(web): x', files: ['apps/web/src/app/people/people-page.ts'] },
    { sha: 'a', subject: 'a feat(web): who', files: ['apps/web/src/app/people/people-page.ts'] },
  ];
  const found = stale(map, list);
  assert.deepEqual([...found.keys()].sort(), [
    'docs/guide/admin/manage-people.md',
    'docs/guide/images/people-list.png',
  ]);
  assert.deepEqual(
    found.get('docs/guide/images/people-list.png').map((c) => c.sha),
    ['a'],
  );
});

test('quoted and bold words, without code, examples, assistant prompts or a list lead', () => {
  const text = [
    '# Page',
    'It says "Maja W. is here" and **Invite**. `"Not this one at all"`',
    '- **A headline.** then **Save**',
    '1. **An invitation**: more',
    'Ask, for example:',
    '',
    '- "Find the open bugs in Dispatch."',
    '| You want | Ask, for example |',
    '| Plan | "Put DSP-15 in the next sprint." |',
    'After the list "Back to the app words".',
    '## With an assistant',
    'Say "Move DSP-12 to Done please".',
    '```',
    '"inside code fence"',
    '```',
  ].join('\n');
  assert.deepEqual(phrases(text), [
    [2, 'quote', 'Maja W. is here'],
    [2, 'bold', 'Invite'],
    [3, 'bold', 'Save'],
    [10, 'quote', 'Back to the app words'],
  ]);
});

test('the app says words with its holes filled by names, values, times and keys', () => {
  const own = mkdtempSync(join(tmpdir(), 'docs-drift-corpus-'));
  after(() => rmSync(own, { recursive: true, force: true }));
  for (const [path, text] of Object.entries({
    'apps/web/src/app/x/a.ts': [
      'const a = $localize`${name}:name: is here`;',
      'const b = $localize`More for ${status.name}:name:`;',
      '// "Maja W. is looking at this issue." in a comment does not count',
      "const c = 'You do not follow it.';",
      "const d = 'Only Admins see this page.';",
      // A comparison is no tag: the words after it still count.
      'const e = (ahead) => (ahead < 0 ? $localize`Was due ${day}:day:` : ahead <= 6 ? $localize`Due ${weekday}:weekday:` : null);',
    ].join('\n'),
    'apps/web/src/app/x/b.html':
      '<p i18n>Changed since your last visit, <time>{{ when }}</time>.</p>\n<span i18n>{count, plural, =1 {one issue} other {# issues}} moved</span>',
  })) {
    mkdirSync(dirname(join(own, path)), { recursive: true });
    writeFileSync(join(own, path), text);
  }
  const text = corpus(own);
  for (const words of [
    'Maja W. is here',
    'More for In QA',
    'Changed since your last visit, 4 hours ago.',
    'You do not follow it',
    '3 issues moved',
    'Maja W. is here. Only Admins see this page.',
    'Due Thursday',
    'Was due Thu 17 Dec',
  ])
    assert.ok(said(words, text), words);
  for (const words of [
    'Maja W. is looking at this issue.',
    'More for the people in the room today',
    'Maja W. is here. Nobody else sees this page.',
  ])
    assert.ok(!said(words, text), words);
});

test('app paths match the routes, children under their parents, a param for <key>', () => {
  const routes = [
    "  { path: 'projects/:key', redirectTo: x },",
    "    path: 'projects/:key/settings',",
    '    loadComponent: () => x,',
    '    children: [',
    "      { path: '' },",
    "      { path: 'fields' },",
    '    ],',
  ].join('\n');
  const paths = routePaths(routes);
  assert.deepEqual(
    badPaths(
      'Open /projects/<key>/settings/fields, /projects/DSP and /projects/DSP/nope. `GET /api/v1/projects/<key>/issues` and /connect/wilco.mcpb are not screens.',
      paths,
    ),
    [[1, '/projects/DSP/nope']],
  );
});

test('the changelog names a migration by number or by a table it makes or changes', () => {
  const notes = unreleased(
    '# C\n\n## [Unreleased]\n\n- Seen (`person`), 0004.\n\n## [0.1.0]\n\nold `live`\n',
  );
  assert.equal(notes, '\n- Seen (`person`), 0004.\n\n');
  assert.ok(named('alter table person add column x', '0003_seen.ts', notes));
  assert.ok(named('', '0004_x.ts', notes));
  assert.ok(!named('create trigger live after insert on person', '0002_live.ts', notes));
});

test('only pinned versions that are not the latest release', () => {
  assert.deepEqual(
    pinnedVersions(
      '`--branch v0.1.0`, `wilco:0.1.1`, WILCO_VERSION=0.1.0, node:24.22.3, 127.0.0.1, 0.1.2 on 0.1.1',
      'v0.1.1',
    ),
    [
      [1, '0.1.0'],
      [1, '0.1.0'],
    ],
  );
});

test('the report on the fixture names each kind of drift', () => {
  const lines = report(root, 'v0.1.0');
  const text = lines.join('\n');
  assert.match(
    text,
    /feat\(web\): People say who is looking: people-list\.png; pages admin\/manage-people\.md/,
  );
  assert.doesNotMatch(text, /roles-members/, 'retaken after its fix');
  assert.match(text, /manage-people\.md:3 {2}"Maja W\. is here"/);
  assert.doesNotMatch(text, /\*\*Invite\*\*/);
  assert.match(text, /App paths no route has: nothing/);
  assert.match(text, /does not name the migration 0002_live\.ts/);
  assert.doesNotMatch(text, /0003_seen/);
  assert.match(text, /after its last change: \S+ fix\(web\): The members list wraps/);
  assert.doesNotMatch(text, /A tool of the repository/);
  assert.match(text, /install\.md:1 {2}0\.0\.9\n {2}docs\/self-host\/install\.md:1 {2}0\.0\.9/);
});
