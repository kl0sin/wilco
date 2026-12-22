// What drifted in the docs since a release (docs/superpowers/specs/2026-12-14-wilco-docs-drift-design.md): pictures and pages whose sources changed after them (docs/guide/covers.json), quoted and bold words the app no longer says, app paths no route has, migrations and commits the CHANGELOG does not name, and old versions in the self-host pages. A report for a person to read, not a check: it always exits 0. The docs-pass skill (.claude/skills/docs-pass/SKILL.md) says what to do with it.
// Usage: node scripts/docs-drift.mjs [since]   (since: the latest tag)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pick } from './affected.mjs';

const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });

const walk = (root, dir) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? walk(root, join(dir, entry.name)) : [join(dir, entry.name)],
      )
    : [];

/** The commits after `since`, newest first: sha, subject and the files each changed. */
export function commits(root, since) {
  return git(root, 'log', '--format=%x00%h %s', '--name-only', `${since}..HEAD`)
    .split('\0')
    .slice(1)
    .map((entry) => {
      const [head, ...files] = entry.trim().split('\n');
      return { sha: head.slice(0, head.indexOf(' ')), subject: head, files: files.filter(Boolean) };
    });
}

const changesWork = (subject) => /^\S+ (feat|fix)(\([^)]*\))?!?:/.test(subject);

/** Each doc covers.json names whose sources a feat or fix commit changed after the doc's own last change: doc → those commits, newest first. */
export function stale(map, list) {
  const last = new Map();
  list.forEach((commit, at) => {
    for (const file of commit.files) if (!last.has(file)) last.set(file, at);
  });
  const found = new Map();
  list.forEach((commit, at) => {
    if (!changesWork(commit.subject)) return;
    const docs = new Set(
      commit.files
        .filter((file) => !file.endsWith('.spec.ts'))
        .flatMap((file) => pick(map, file) ?? [])
        .map((doc) => normalize(join('docs/guide', doc))),
    );
    for (const doc of docs) {
      if ((last.get(doc) ?? Infinity) <= at) continue;
      found.set(doc, [...(found.get(doc) ?? []), commit]);
    }
  });
  return found;
}

// Stand-ins in the docs for what the app fills in: the demo's people and projects, issue keys, numbers, times and dates, an elision.
const FILLED = new RegExp(
  [
    /Anna K\.|Piotr|Jan S\.|Tom R\.|Maja W\.|Olek B\.|Ewa N\.|Dispatch|Depot floor|Yard checks|Ideas board/,
    /\b(?:an?|one|two|\d+) (?:second|minute|hour|day|week|month|year)s?(?: ago)?|\b(?:yesterday|today|tomorrow)\b/,
    /\b[A-Za-z]{2,5}-\d+\b|#?\b\d+(?:[.,:]\d+)*\b|…|\.\.\.|\S+@\S+|\b[\w-]+\.[a-z][a-z0-9]{1,3}\b|[›·]/,
    /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/,
  ]
    .map((each) => each.source)
    .join('|'),
  'g',
);

/** The quoted sentences and bold words of a Markdown text, outside code: [line, kind, words]. */
export function phrases(text) {
  const out = [];
  let fenced = false;
  let heading = '';
  let asking = false;
  text.split('\n').forEach((raw, index) => {
    if (/^\s*```/.test(raw)) fenced = !fenced;
    if (fenced || /^\s*(<!--|\|?\s*-{3})/.test(raw)) return;
    if (/^#{1,6} /.test(raw)) heading = raw;
    const line = raw.replace(/`[^`]*`/g, '').replace(/\]\([^)]*\)/g, ']');
    // What to ask an assistant is the reader's words, not the app's: the quotes of a section about assistants, of a line that offers examples, and of the list or table after it.
    if (/for example|\bask\b/i.test(raw)) asking = true;
    else if (raw.trim() && !/^\s*([-|]|\d+\.)/.test(raw)) asking = false;
    if (!asking && !/with an assistant/i.test(heading))
      for (const [, straight, curly] of line.matchAll(/"([^"]+)"|“([^”]+)”/g)) {
        const words = straight ?? curly;
        if (/\p{L}{2,}.*\s\p{L}{2,}/u.test(words)) out.push([index + 1, 'quote', words]);
      }
    for (const [whole, words] of line.matchAll(/\*\*([^*]+)\*\*/g))
      // A list item's bold lead ("- **Sign in by invitation.**", "1. **An invitation**:") is a headline, not the app's words.
      if (
        !line
          .trimStart()
          .replace(/^(-|\d+\.) /, '')
          .startsWith(whole)
      )
        out.push([index + 1, 'bold', words]);
  });
  return out;
}

const HOLE = '\u0001';
const CUT = '\u0002';
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the app can say, from the web's and the API's sources, the contracts, the CLI, the demo seed and the scripts that make the pictures' data, without comments: `text`, one string with one space for any run of white space, and `lines`, each string or run of words between tags as a pattern whose holes (`${…}`, `{{ … }}`, an ICU block, an inline tag) take any words. */
export function corpus(root) {
  const files = [
    ...walk(root, 'apps/web/src/app').filter((file) => !file.includes('/styleguide/')),
    ...walk(root, 'apps/api/src'),
    ...walk(root, 'packages/contracts/src'),
    ...walk(root, 'packages/cli/src'),
    ...walk(root, 'e2e/guide'),
    ...walk(root, 'e2e/readme'),
    'scripts/demo-seed.mjs',
  ].filter(
    (file) =>
      /\.(ts|html|mjs)$/.test(file) && !file.endsWith('.spec.ts') && existsSync(join(root, file)),
  );
  const source = files
    .map((file) =>
      readFileSync(join(root, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/^\s*\/\/.*$/gm, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' '),
    )
    .join('\n')
    .replace(/&nbsp;|&#160;|&ngsp;/g, ' ');
  let holed = source
    .replace(/\$\{[^}]*\}(:[\w-]+:)?/g, HOLE)
    .replace(/\{\{[^}]*\}\}/g, HOLE)
    .replace(/<\/?(b|strong|em|i|a|span|kbd|code|time|ng-container|abbr)\b[^>]*>/g, HOLE);
  // An ICU block, to its matching brace: {count, plural, =1 {issue} other {issues}}.
  for (let at; (at = holed.search(/\{[^{},]+, ?(plural|select),/)) >= 0;) {
    let end = at;
    for (let depth = 0; end < holed.length; end++) {
      depth += holed[end] === '{' ? 1 : holed[end] === '}' ? -1 : 0;
      if (!depth) break;
    }
    holed = holed.slice(0, at) + HOLE + holed.slice(end + 1);
  }
  const lines = holed
    .replace(/<\/?[A-Za-z][^>]*>|@\w+( ?\([^)]*\))?|['"`;{}]|\n\s*\n/g, CUT)
    .replace(/\s+/g, ' ')
    .split(CUT)
    .map((line) => line.replace(/[‘’]/g, "'").trim())
    .filter((line) => line.includes(HOLE) && /\p{L}{3,}/u.test(line))
    .map((line) => {
      const pieces = line.toLowerCase().split(new RegExp(`\\s*${HOLE}[\\s${HOLE}]*`));
      const literal = pieces.reduce((a, b) => (b.length > a.length ? b : a), '');
      // A hole takes what the app fills in, a name or a value: up to three words.
      const pattern = pieces.map(escape).join('\\s*(?:\\S+(?:\\s+\\S+){0,2})?\\s*');
      return { literal, pattern: new RegExp(`^${pattern}[.:]?$`) };
    });
  return { text: source.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').toLowerCase(), lines };
}

/** Whether the app says these words, in any case, sentence by sentence: one of its lines with holes says the whole of them, or every piece between the stand-ins is in its text, as it is or without its last full stop. */
export function said(words, corpus) {
  // Sentences the app writes in strings of their own ("GitHub is not connected yet." then "An organisation admin connects GitHub.") are each looked up.
  const sentences = words
    .replace(/[‘’]/g, "'")
    .trim()
    .split(/(?<=[.?!])\s+(?=[A-Z])/);
  return sentences.length > 1
    ? sentences.every((each) => said(each, corpus))
    : saidWhole(sentences[0], corpus);
}

function saidWhole(plain, { text, lines }) {
  const lower = plain.toLowerCase();
  if (lines.some(({ literal, pattern }) => lower.includes(literal) && pattern.test(lower)))
    return true;
  return plain
    .split(FILLED)
    .map((piece) => piece.trim().toLowerCase())
    .filter((piece) => /\p{L}/u.test(piece))
    .every((piece) => text.includes(piece) || text.includes(piece.replace(/[.:,;]$/, '')));
}

/** The app's route paths, children joined to their parents: ['projects/:key/issues', ...]. */
export function routePaths(routes) {
  const all = [...routes.matchAll(/\bpath: '([^']*)'/g)].map(([, path]) => path);
  const parents = [...routes.matchAll(/path: '([^']+)',[^{}[\]]*children: \[/g)].map(([, p]) => p);
  return [...all, ...parents.flatMap((p) => all.map((c) => (c ? `${p}/${c}` : p)))];
}

const APP =
  /(?<![\w.:/>-])\/((?:projects|issues|settings|ideas|people|connect|for-you|help)(?:\/[\w:<>-]+(?:\.[\w-]+)*)*)/g;

/** The app paths a text writes that no route matches: [line, path]. */
export function badPaths(text, paths) {
  const shapes = paths.map((path) => path.split('/'));
  const out = [];
  text.split('\n').forEach((line, index) => {
    for (const [, written] of line.matchAll(APP)) {
      // A file the server hands out (`/connect/wilco.mcpb`) is not a screen.
      if (/\.[a-z]+$/.test(written)) continue;
      const parts = written.split('/');
      const fits = shapes.some(
        (shape) =>
          shape.length === parts.length &&
          shape.every((part, at) => part === parts[at] || part.startsWith(':')),
      );
      if (!fits) out.push([index + 1, `/${written}`]);
    }
  });
  return out;
}

/** The [Unreleased] part of a changelog. */
export const unreleased = (changelog) =>
  /^## \[Unreleased\]\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(changelog)?.[1] ?? '';

/** Whether [Unreleased] names a migration: its number, or a table it makes or changes in backticks. */
export function named(migration, name, notes) {
  const number = /^(\d+)_/.exec(name)?.[1];
  const tables = [...migration.matchAll(/(?:create|alter) table "?([a-z_]+)/gi)].map(([, t]) => t);
  return notes.includes(number) || tables.some((table) => notes.includes(`\`${table}\``));
}

/** The versions a text pins (`v0.1.1`, `wilco:0.1.1`, `WILCO_VERSION=0.1.1`, `wilco/0.1.1`) that are not the latest release: [line, version]. A bare number is an example ("0.1.2 on 0.1.1") and is left alone. */
export function pinnedVersions(text, latest) {
  const out = [];
  text.split('\n').forEach((line, index) => {
    for (const [, version] of line.matchAll(/(?:\bv|wilco[:/]|=)(\d+\.\d+\.\d+)(?![\d]|\.\d)/gi))
      if (version !== latest.replace(/^v/, '')) out.push([index + 1, version]);
  });
  return out;
}

/** The report, as lines. */
export function report(root, since) {
  const read = (path) => readFileSync(join(root, path), 'utf8');
  const map = JSON.parse(read('docs/guide/covers.json'));
  const list = commits(root, since);
  const latest = git(root, 'describe', '--tags', '--abbrev=0').trim();
  const out = [];
  const section = (title, lines) => {
    out.push(`${title}${lines.length ? '' : ': nothing'}`);
    for (const line of lines) out.push(`  ${line}`);
  };
  const found = stale(map, list);
  // One line per feat commit, newest first, naming the pictures and pages it is the newest feat after, so one look at the commit judges them all; the docs only fixes touched share one line. A fix seldom changes what a page says or a picture shows, so they are not spelled out.
  const byCommit = new Map();
  const fixes = [];
  for (const doc of [...found.keys()].sort()) {
    const feat = found.get(doc).find((commit) => /^\S+ feat/.test(commit.subject));
    if (feat) byCommit.set(feat, [...(byCommit.get(feat) ?? []), doc]);
    else fixes.push(doc);
  }
  const names = (docs) => {
    const short = (doc) => doc.replace(/^docs\/(guide\/(images\/)?)?/, '');
    const pictures = docs.filter((doc) => doc.endsWith('.png')).map(short);
    const pages = docs.filter((doc) => doc.endsWith('.md')).map(short);
    return [pictures.join(' '), pages.length ? `pages ${pages.join(' ')}` : '']
      .filter(Boolean)
      .join('; ');
  };
  section(`Pictures and pages whose sources changed after them (${since}..HEAD)`, [
    ...[...byCommit]
      .sort(([a], [b]) => list.indexOf(a) - list.indexOf(b))
      .map(([commit, docs]) => `${commit.subject}: ${names(docs)}`),
    ...(fixes.length ? [`fix commits only: ${names(fixes)}`] : []),
  ]);

  const pages = [
    ...walk(root, 'docs/guide').filter((f) => f.endsWith('.md')),
    ...walk(root, 'docs/self-host').filter((f) => f.endsWith('.md')),
  ].sort();
  const changelog = existsSync(join(root, 'CHANGELOG.md')) ? read('CHANGELOG.md') : '';
  const notes = unreleased(changelog);
  const notesAt = changelog.slice(0, changelog.indexOf(notes)).split('\n').length - 1;
  const ok = existsSync(join(root, 'docs/guide/words-ok.txt'))
    ? new Set(
        read('docs/guide/words-ok.txt')
          .split('\n')
          .filter((l) => l && !l.startsWith('#')),
      )
    : new Set();
  const text = corpus(root);
  const unsaid = (file, body, offset = 0) =>
    phrases(body)
      .filter(([, , words]) => !ok.has(words) && !said(words, text))
      .map(
        ([at, kind, words]) =>
          `${file}:${at + offset}  ${kind === 'bold' ? `**${words}**` : `"${words}"`}`,
      );
  section('Words the app does not say (quoted or bold)', [
    ...pages.flatMap((page) => unsaid(page, read(page))),
    ...unsaid('CHANGELOG.md', notes, notesAt),
  ]);

  const paths = existsSync(join(root, 'apps/web/src/app/app.routes.ts'))
    ? routePaths(read('apps/web/src/app/app.routes.ts'))
    : [];
  section(
    'App paths no route has',
    [...pages, 'README.md', 'CHANGELOG.md']
      .filter((file) => existsSync(join(root, file)))
      .flatMap((file) => badPaths(read(file), paths).map(([at, path]) => `${file}:${at}  ${path}`)),
  );

  const migrations = git(
    root,
    'diff',
    '--name-only',
    '--diff-filter=A',
    `${since}..HEAD`,
    '--',
    'apps/api/src/db/migrations/',
  )
    .split('\n')
    .filter((file) => /\/\d+_[^/]+\.ts$/.test(file));
  const logged = list.findIndex((commit) => commit.files.includes('CHANGELOG.md'));
  const after = list
    .slice(0, logged < 0 ? list.length : logged)
    // Only a change of the product: the docs tooling's own commits change nothing a reader sees.
    .filter((c) => changesWork(c.subject) && c.files.some((f) => /^(apps|packages)\//.test(f)));
  section('CHANGELOG', [
    ...migrations
      .filter((file) => !named(read(file), file.split('/').pop(), notes))
      .map((file) => `[Unreleased] does not name the migration ${file.split('/').pop()}`),
    ...after.slice(0, 10).map((c) => `after its last change: ${c.subject}`),
    ...(after.length > 10 ? [`after its last change: ${after.length - 10} more`] : []),
  ]);

  section(
    `Versions in docs/self-host that are not ${latest}`,
    pages
      .filter((page) => page.startsWith('docs/self-host/'))
      .flatMap((page) =>
        pinnedVersions(read(page), latest).map(([at, v]) => `${page}:${at}  ${v}`),
      ),
  );
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const since = process.argv[2] ?? git(root, 'describe', '--tags', '--abbrev=0').trim();
  console.log(report(root, since).join('\n'));
}
