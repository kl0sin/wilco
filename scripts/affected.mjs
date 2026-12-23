// Chooses what a branch's change needs beyond the quick checks and the unit suites, from the files it changes: the styleguide categories that show them (apps/web/src/app/styleguide/covers.json), the flow files about them (e2e/flows/covers.json) and the API e2e-spec files of the API folders it changes. scripts/land.sh runs only those. It is a daytime choice, not a proof: the night's full CI runs everything. It also names the docs that show the changed files (docs/guide/covers.json) and that the branch does not change itself, for land.sh to warn about.
// Usage: node scripts/affected.mjs [--all] [base]   (base: main; the files are `git diff --name-only <base>...HEAD`)
// Prints why on stderr and four lines on stdout: LOOK <category ...>, FLOWS <flows/x.spec.ts ...>, API <test/x.e2e-spec.ts ...>, each a list or *, and DOCS <doc ...>, a list.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const json = (path) => JSON.parse(read(path));

/** The value of the longest key that starts the path, or undefined. */
export function pick(map, path) {
  let best;
  for (const key of Object.keys(map))
    if (path.startsWith(key) && !(best?.length > key.length)) best = key;
  return best === undefined ? undefined : map[best];
}

const add = (into, value) => {
  if (value === '*' || into === '*') return '*';
  for (const each of value) into.add(each);
  return into;
};

/** Every relative path a source file names (imports, lazy imports, templateUrl, styleUrl), resolved to a file of apps/web/src. */
export function references(file) {
  const out = [];
  for (const [, spec] of read(file).matchAll(/'(\.\.?\/[^']+)'/g)) {
    const path = normalize(join(dirname(file), spec));
    for (const each of [path, `${path}.ts`, `${path}/index.ts`])
      if (/\.(ts|html|css)$/.test(each) && existsSync(join(root, each))) {
        out.push(each);
        break;
      }
  }
  return out;
}

const walk = (dir) =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
/** The web app's source files that are not unit tests. */
export const webFiles = () =>
  walk('apps/web/src/app').filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));

/** The files outside ui/ that use a ui/ file, directly or through other ui/ files. */
export function uiUsers(file) {
  const users = new Map();
  for (const each of webFiles())
    for (const target of references(each)) users.set(target, [...(users.get(target) ?? []), each]);
  const queue = [file, file.replace(/\.(html|css)$/, '.ts')];
  const seen = new Set(queue);
  const found = new Set();
  while (queue.length)
    for (const user of users.get(queue.pop()) ?? []) {
      if (seen.has(user)) continue;
      seen.add(user);
      if (user.startsWith('apps/web/src/app/ui/')) queue.push(user);
      else found.add(user);
    }
  return [...found];
}

/** The @case each changed line of styleguide.html sits in (from the hunks of a `git diff -U0`), or * for a line outside every case, or when no hunk is read. */
export function htmlCategories(diff, html = read('apps/web/src/app/styleguide/styleguide.html')) {
  const caseAt = [];
  let current = '*';
  for (const line of html.split('\n')) {
    const found = /^\s*@case \('([a-z-]+)'\)/.exec(line);
    if (found) current = found[1];
    else if (/^\}/.test(line)) current = '*';
    caseAt.push(current);
  }
  const out = new Set();
  for (const [, start, count = '1'] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm))
    for (let line = Number(start); line < Number(start) + Math.max(Number(count), 1); line++)
      out.add(caseAt[line - 1] ?? '*');
  return !out.size || out.has('*') ? '*' : [...out];
}

// Four styleguide tests read a reference style on another category's page (step 2's split): the pressed filter in issue/ and the Showing line in ideas/ against controls' parts, the deleted row in settings/ against the issue list's row, the pill in ideas/ against the board's. A change to the referenced category runs these too.
const ALSO_LOOK = { controls: ['issue', 'ideas'], issue: ['settings'], board: ['ideas'] };

// What every spec rests on, and issues/, whose services serve the board, the backlog, comments, links, epics, sprints and undo alike.
const SHARED_API = ['access', 'auth', 'config', 'db', 'http', 'issues', 'web'];
const API_ALSO = { code: ['releases', 'environments'], organisation: ['org'] };

/** The API e2e-spec files a changed path needs: * for what every spec rests on. */
export function apiSpecs(path, specs) {
  const spec = /^apps\/api\/test\/([^/]+\.e2e-spec\.ts)$/.exec(path);
  if (spec) return specs.includes(spec[1]) ? [`test/${spec[1]}`] : [];
  if (/^apps\/api\/(test\/(support|fixtures)\/|vitest\.config\.e2e\.ts|package\.json)/.test(path))
    return '*';
  // The terminal client (CLI design 2026-12-10): its end-to-end spec runs it against the API.
  if (path.startsWith('packages/cli/')) return ['test/cli.e2e-spec.ts'];
  // The guide the app ships (help prototype): its index, pages and pictures are what the help spec reads.
  if (path.startsWith('docs/guide/'))
    return specs.includes('help.e2e-spec.ts') ? ['test/help.e2e-spec.ts'] : [];
  let name;
  const api = /^apps\/api\/src\/(?:([^/]+)\/)?/.exec(path);
  const contract = /^packages\/contracts\/src\/([a-z-]+)\.ts$/.exec(path);
  if (api) {
    name = api[1];
    if (!name || SHARED_API.includes(name)) return '*';
  } else if (contract) name = contract[1];
  else return [];
  const stems = [name, name.replace(/s$/, ''), ...(API_ALSO[name] ?? [])];
  const found = specs.filter(
    (file) =>
      stems.some((stem) => file.startsWith(`${stem}-`) || file.startsWith(`${stem}.`)) ||
      (api && read(`apps/api/test/${file}`).includes(`../src/${name}/`)),
  );
  return found.length ? found.map((file) => `test/${file}`) : '*';
}

/** A top-level section of a lockfile's document: its first line and the lines under it, or undefined. */
const section = (doc, name) =>
  new RegExp(`^${name}:.*\\n[\\s\\S]*?(?=^\\S|(?![\\s\\S]))`, 'm').exec(doc)?.[0];

/** The blocks of a lockfile section's entries ("  key:" and the lines under it, or its value on the line), by key, quotes left out. */
function entries(doc, name) {
  const out = {};
  let key;
  for (const line of section(doc, name)?.split('\n').slice(1) ?? []) {
    // "  key:", or with its value on the line ("  nodemailer@10.6.7: {}").
    const head = /^ {2}('[^']*'|[^\s'][^\s:]*):(?: (.*))?$/.exec(line);
    if (head) out[(key = head[1].replace(/^'(.*)'$/, '$1'))] = head[2] ? `${head[2]}\n` : '';
    else if (key && line.trim()) out[key] += `${line}\n`;
  }
  return out;
}

/** What a block depends on: in an importer, each name with its `version:` line under it; in a snapshot, each "name: version" line. */
const dependsOn = (block) =>
  [
    ...block.matchAll(
      /^ {6}('[^']+'|[^\s:'-][^:\n]*):(?: (.+))?\n(?: {8}specifier: .*\n)?(?: {8}version: (.+))?/gm,
    ),
  ].map(([, name, version, pinned]) => [name.replace(/^'(.*)'$/, '$1'), pinned ?? version]);

/** The importers of pnpm-lock.yaml whose packages differ between two versions of it: what each resolves, through what those depend on and the workspaces it links, entry by entry. The root ('.') when anything else differs or nothing is read: an importer added or taken away (the image builds every workspace), pnpm's own document, and every section but the importers, packages and snapshots (the settings, the overrides, a patch, a catalog, one not known yet). */
export function lockImporters(before, after) {
  const read = (text) => {
    const docs = text.split(/^---$/m).filter((doc) => doc.trim());
    const doc = docs.at(-1) ?? '';
    const traced = ['importers', 'packages', 'snapshots'];
    return {
      rest: [
        ...docs.slice(0, -1),
        traced.reduce((left, name) => left.replace(section(left, name) ?? '', ''), doc),
      ].join('---'),
      importers: entries(doc, 'importers'),
      packages: entries(doc, 'packages'),
      snapshots: entries(doc, 'snapshots'),
    };
  };
  const [a, b] = [read(before), read(after)];
  const [names, others] = [Object.keys(a.importers).sort(), Object.keys(b.importers).sort()];
  if (!names.length || a.rest !== b.rest || names.join('\n') !== others.join('\n')) return ['.'];
  /** Every entry an importer reaches, each with its block. */
  const reach = (lock, importer) => {
    const seen = new Map();
    const queue = [`importer ${importer}`];
    while (queue.length) {
      const id = queue.pop();
      if (seen.has(id)) continue;
      const [kind, key] = [id.slice(0, id.indexOf(' ')), id.slice(id.indexOf(' ') + 1)];
      const block =
        kind === 'importer'
          ? (lock.importers[key] ?? '')
          : (lock.snapshots[key] ?? '') + (lock.packages[key.replace(/\(.*$/, '')] ?? '');
      seen.set(id, block);
      for (const [name, at] of dependsOn(block))
        if (at?.startsWith('link:'))
          queue.push(`importer ${normalize(join(kind === 'importer' ? key : '.', at.slice(5)))}`);
        // An alias ("string-width-cjs: string-width@4.2.3") names its package itself.
        else if (at) queue.push(`package ${/^@?[^@(]+@/.test(at) ? at : `${name}@${at}`}`);
    }
    return [...seen].sort().join('\n');
  };
  return names.filter((importer) => reach(a, importer) !== reach(b, importer));
}

/** The docs (repository paths) docs/guide/covers.json names for the changed files, less the ones the change itself touches. A unit test shows nothing. */
export function docsOf(files, map = json('docs/guide/covers.json')) {
  const docs = new Set(
    files
      .filter((file) => !file.endsWith('.spec.ts'))
      .flatMap((file) => (pick(map, file) ?? []).map((doc) => normalize(join('docs/guide', doc)))),
  );
  return [...docs].filter((doc) => !files.includes(doc)).sort();
}

/** The workspace's folders that hold a package, as pnpm-workspace.yaml lists them (a folder, or each folder of one: `apps/*`). */
const workspaces = () =>
  [...(section(read('pnpm-workspace.yaml'), 'packages') ?? '').matchAll(/^ {2}- (\S+)$/gm)]
    .flatMap(([, glob]) =>
      glob.endsWith('/*')
        ? readdirSync(join(root, glob.slice(0, -2))).map((dir) => `${glob.slice(0, -2)}/${dir}`)
        : [glob],
    )
    .filter((dir) => existsSync(join(root, dir, 'package.json')));

/** pnpm-lock.yaml at a commit, or '' where it cannot be read. */
const lockAt = (rev) => {
  try {
    return execFileSync('git', ['show', `${rev}:pnpm-lock.yaml`], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    });
  } catch {
    return '';
  }
};

/** What the changed files need, and a line of why per file. A changed pnpm-lock.yaml counts as the package.json of each importer whose packages it changes (`lockImporters`, or `lock` given), the root's as every workspace package's. */
export function choose(files, { all = false, base = 'main', lock } = {}) {
  const looks = json('apps/web/src/app/styleguide/covers.json');
  const flowMap = json('e2e/flows/covers.json');
  const flowNames = readdirSync(join(root, 'e2e/flows'))
    .filter((f) => f.endsWith('.spec.ts'))
    .map((f) => f.slice(0, -'.spec.ts'.length));
  const specs = readdirSync(join(root, 'apps/api/test')).filter((f) => f.endsWith('.e2e-spec.ts'));
  const flowsOf = (value) =>
    value === '*' || value === undefined
      ? '*'
      : value.flatMap((name) =>
          name.endsWith('*')
            ? flowNames.filter((each) => each.startsWith(name.slice(0, -1)))
            : [name],
        );
  const docs = docsOf(files);
  if (all) return { look: '*', flows: '*', api: '*', docs, why: ['--all: everything'] };
  let look = new Set();
  let flows = new Set();
  let api = new Set();
  const why = [];
  let changed = files;
  if (files.includes('pnpm-lock.yaml')) {
    const importers =
      lock ??
      lockImporters(
        lockAt(
          execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
        ),
        lockAt('HEAD'),
      );
    // The root is every workspace package.
    const manifests = importers.flatMap((each) =>
      each === '.'
        ? ['package.json', ...workspaces().map((dir) => `${dir}/package.json`)]
        : [`${each}/package.json`],
    );
    why.push(
      `pnpm-lock.yaml\n    changes the packages of ${importers.join(' ') || 'no importer'}: ${manifests.join(' ') || 'nothing'}`,
    );
    changed = [...files.filter((file) => file !== 'pnpm-lock.yaml'), ...manifests];
  }
  for (const file of changed) {
    // A unit test is run by the unit suites, which land.sh always runs.
    if (/^(apps|packages)\/[^/]+\/src\/.*\.spec\.ts$/.test(file)) {
      why.push(`${file}\n    a unit test: the unit suites`);
      continue;
    }
    let l = [];
    let f = [];
    const sg = /^e2e\/styleguide\/([a-z-]+)\//.exec(file);
    const flow = /^e2e\/flows\/([^/]+)\.spec\.ts$/.exec(file);
    if (sg && existsSync(join(root, 'e2e/styleguide', sg[1]))) l = [sg[1]];
    else if (file === 'apps/web/src/app/styleguide/styleguide.html')
      l = htmlCategories(
        execFileSync('git', ['diff', '-U0', `${base}...HEAD`, '--', file], {
          cwd: root,
          encoding: 'utf8',
        }),
      );
    else l = pick(looks, file) ?? [];
    if (flow) f = flowNames.includes(flow[1]) ? [flow[1]] : [];
    else if (file.startsWith('apps/web/src/app/ui/')) {
      // A file nothing imports by path (a stylesheet another one imports, say) runs every flow.
      const each = uiUsers(file).map((user) => flowsOf(pick(flowMap, user)));
      f = !each.length || each.includes('*') ? '*' : [...new Set(each.flat())];
    } else {
      const value = pick(flowMap, file);
      f = value === undefined && !/^apps\/(web|api)\/src\//.test(file) ? [] : flowsOf(value);
    }
    const a = apiSpecs(file, specs);
    look = add(look, l);
    flows = add(flows, f);
    api = add(api, a);
    const show = (value) => (value === '*' ? 'all' : [...value].join(' ') || '-');
    why.push(`${file}\n    styleguide: ${show(l)}   flows: ${show(f)}   api e2e: ${show(a)}`);
  }
  if (look !== '*')
    for (const each of [...look]) for (const also of ALSO_LOOK[each] ?? []) look.add(also);
  return {
    look: look === '*' ? '*' : [...look].sort(),
    flows: flows === '*' ? '*' : [...flows].sort().map((name) => `flows/${name}.spec.ts`),
    api: api === '*' ? '*' : [...api].sort(),
    docs,
    why,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const base = args.find((arg) => !arg.startsWith('--')) ?? 'main';
  const files = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  const choice = choose(files, { all, base });
  const line = (value) => (value === '*' ? '*' : value.join(' '));
  console.error(`What the change against ${base} needs (${files.length} files):`);
  for (const each of choice.why) console.error(`  ${each}`);
  console.error(
    `Chosen: styleguide ${line(choice.look) || 'none'}; flows ${line(choice.flows) || 'none'}; api e2e ${line(choice.api) || 'none'}`,
  );
  console.log(
    `LOOK ${line(choice.look)}\nFLOWS ${line(choice.flows)}\nAPI ${line(choice.api)}\nDOCS ${choice.docs.join(' ')}`,
  );
}
