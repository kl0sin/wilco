// The public site (the "landing" prototype, option B, approved 2026-12-07): `node scripts/site.mjs [out]` writes plain HTML into site/dist (or `out`) from what the repository already has: the README's words (the product page below, kept equal to README.md by hand), CHANGELOG.md, docs/guide and docs/self-host. The app's tokens, fonts and mark; marked, the app's own; the search ranks pages with the app's scorer (packages/contracts/src/help-search.ts). Every link is relative, so the site works under any folder, as GitHub's project pages serve it (https://<owner>.github.io/wilco/). No request leaves the site. .github/workflows/pages.yml publishes it on GitHub Pages.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { MARK, lockup } from './logo.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..') + '/';
/** The repository's address on GitHub: not chosen yet. Every link to the repository comes from here. */
export const REPO = 'https://github.com/kl0sin/wilco';
// Where GitHub Pages serves the site: link previews (Slack, LinkedIn, iMessage) need whole addresses. Their picture is a JPEG: Slack showed an empty box for the palette PNG.
export const SITE = 'https://kl0sin.github.io/wilco/';
const blob = (path) => `${REPO}/blob/main/${path}`;
const VERSION = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).version;
const fromWeb = createRequire(`${ROOT}apps/web/package.json`);
const { Marked } = await import(pathToFileURL(fromWeb.resolve('marked')).href);

const esc = (t) =>
  String(t).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
/** The way from the output file `from` to the output path `to`, both relative to the site's root. */
const rel = (from, to) => posix.relative(posix.dirname(from), to) || posix.basename(to);
/** A PNG's size from its header, halved when `half` (the guide's shots and the README's pictures are 2x), as apps/api/src/help/guide.ts reads them. */
const pngSize = (file, half = true) => {
  const b = readFileSync(file);
  const k = half ? 2 : 1;
  return [Math.round(b.readUInt32BE(16) / k), Math.round(b.readUInt32BE(20) / k)];
};

const LOCK = lockup('currentColor');
const WORD = LOCK.body.match(/<path transform="translate\([^)]*\)" d="([^"]+)"\/><\/g>$/)[1];
const [HALF_A, HALF_B] = MARK.split(/(?=M)/);
const ICON = {
  theme:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor"/></svg>',
  search:
    '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="4.75"/><path d="m10.6 10.6 3.4 3.4"/></svg>',
};

/* ---------- the guide and the self-host pages ---------- */

const CATEGORIES = {
  start: 'Get started',
  issues: 'Work on issues',
  views: 'Find and arrange work',
  plan: 'Plan',
  ideas: 'Ideas',
  assistants: 'Work with an assistant',
  admin: 'Run a project or the organisation',
  'self-host': 'Run it yourself',
};

// frontMatter and headingsOf are copies of apps/api/src/help/guide.ts (that file is a Nest service, with decorators, so a script cannot import it); slug is guide-blocks.ts's (the web app's), GitHub's heading ids.
function frontMatter(text) {
  const found = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!found) return { meta: {}, body: text };
  const meta = {};
  for (const line of found[1].split(/\r?\n/)) {
    const pair = /^(\w+):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1]] = pair[2].trim();
  }
  return { meta, body: text.slice(found[0].length) };
}
function headingsOf(markdown) {
  const found = [];
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && line.startsWith('## '))
      found.push(line.slice(3).replace(/[*_`]/g, '').trim());
  }
  return found;
}
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

/** Every page of the guide and of Run it yourself, each category in the order its home lists it. */
function readDocs() {
  const home = readFileSync(`${ROOT}docs/guide/README.md`, 'utf8');
  const hostHome = readFileSync(`${ROOT}docs/self-host/README.md`, 'utf8');
  const listed = [
    ...[...home.matchAll(/\]\(([a-z]+\/[a-z0-9-]+)\.md\)/g)].map(([, p]) => p),
    ...[...hostHome.matchAll(/\]\(([a-z0-9-]+)\.md\)/g)].map(([, n]) => `self-host/${n}`),
  ];
  const cats = [];
  for (const [id, name] of Object.entries(CATEGORIES)) {
    const dir = id === 'self-host' ? 'docs/self-host' : `docs/guide/${id}`;
    const pages = readdirSync(ROOT + dir)
      .filter((file) => /^[a-z0-9-]+\.md$/.test(file) && file !== 'README.md')
      .map((file) => {
        const { meta, body } = frontMatter(readFileSync(`${ROOT}${dir}/${file}`, 'utf8'));
        const path = `${id}/${file.slice(0, -3)}`;
        // A self-host page has no front matter: its summary is its line on the self-host home, its search words a comment under its title (`<!-- also: … -->`, hidden on GitHub).
        const line = new RegExp(`\\]\\(${file}\\):\\s*(.*)$`, 'm').exec(hostHome)?.[1] ?? '';
        return {
          path,
          category: id,
          title: meta.title || /^# (.*)$/m.exec(body)?.[1] || path,
          summary: meta.summary || line.replace(/[`*]/g, '').replace(/^./, (c) => c.toUpperCase()),
          also: (meta.also || /^<!-- also: (.*) -->$/m.exec(body)?.[1] || '')
            .split(',')
            .map((e) => e.trim())
            .filter(Boolean),
          headings: headingsOf(body),
          markdown: body
            .replace(/^\s*# .*\r?\n/, '')
            .replace(/^<!-- also: .* -->\r?\n/m, '')
            .trimStart(),
          source: `${dir}/${file}`,
        };
      })
      .sort((a, b) => (listed.indexOf(a.path) + 1 || 999) - (listed.indexOf(b.path) + 1 || 999));
    cats.push({ id, name, pages });
  }
  return { cats, pages: cats.flatMap((c) => c.pages), home, hostHome };
}

/** Where a link in the Markdown file `source` (a repository path) goes from the output file `from`: a page of the site, a guide picture, or the file on GitHub. Null: keep the words only. */
function docHref(href, source, from) {
  if (/^(https?:|mailto:|#)/i.test(href)) return href;
  const [target, hash] = href.split('#');
  const path = posix.normalize(posix.join(posix.dirname(source), target));
  let m;
  let out = null;
  if ((m = /^docs\/guide\/images\/(.+)$/.exec(path))) out = `assets/guide/${m[1]}`;
  else if (path === 'docs/guide/README.md') out = 'docs/index.html';
  else if (path === 'docs/self-host/README.md') out = 'docs/self-host/index.html';
  else if (path === 'CHANGELOG.md') out = 'changelog.html';
  else if ((m = /^docs\/guide\/([a-z]+\/[a-z0-9-]+)\.md$/.exec(path))) out = `docs/${m[1]}.html`;
  else if ((m = /^docs\/self-host\/([a-z0-9-]+)\.md$/.exec(path)))
    out = `docs/self-host/${m[1]}.html`;
  else if (!path.startsWith('..')) return blob(path) + (hash ? `#${hash}` : '');
  if (!out) return null;
  return rel(from, out) + (hash ? `#${hash}` : '');
}

function renderMd(markdown, source, from) {
  const marked = new Marked({
    gfm: true,
    renderer: {
      html: ({ text }) => esc(text),
      heading({ tokens, depth, text }) {
        return `<h${depth} id="${slug(text.replace(/[*_`]/g, ''))}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const words = this.parser.parseInline(tokens);
        const to = docHref(href, source, from);
        return to === null ? words : `<a href="${esc(to)}">${words}</a>`;
      },
      image({ href, text }) {
        const to = docHref(href, source, from);
        const name = /images\/([a-z0-9-]+\.png)$/.exec(href)?.[1];
        const size = name ? pngSize(`${ROOT}docs/guide/images/${name}`) : null;
        return to
          ? `<img src="${esc(to)}" alt="${esc(text)}"${size ? ` width="${size[0]}" height="${size[1]}"` : ''} loading="lazy" decoding="async">`
          : esc(text);
      },
    },
  });
  // GitHub's alerts (> [!NOTE]) read as a plain quiet paragraph: no tinted callout.
  return marked.parse(markdown.replace(/^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n/gm, ''));
}

/* ---------- the frame of every page ---------- */

const NAV = [
  ['Guide', 'docs/index.html', 'guide'],
  ['Run it yourself', 'docs/self-host/index.html', 'self-host'],
  ['Changelog', 'changelog.html', 'changelog'],
];

function page({ file, title, current = '', body, docs = false, scripts = [] }) {
  const to = (path) => rel(file, path);
  const root = posix.relative(posix.dirname(file), '.');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="An issue tracker your AI assistant can work in, on your own server.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="wilco">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="An issue tracker your AI assistant can work in, on your own server.">
<meta property="og:url" content="${SITE}${file === 'index.html' ? '' : file}">
<meta property="og:image" content="${SITE}assets/social-preview.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="wilco, will comply. An issue tracker your AI assistant can work in.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="An issue tracker your AI assistant can work in, on your own server.">
<meta name="twitter:image" content="${SITE}assets/social-preview.jpg">
<link rel="icon" href="${to('assets/mark.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${to('assets/tokens.css')}">
<link rel="stylesheet" href="${to('assets/site.css')}">
<script>try{var t=localStorage.getItem('wilco.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script>
</head>
<body${docs ? ' class="docs"' : ''} data-root="${root ? `${root}/` : ''}">
<a class="skip" href="#main">Skip to the content</a>
<div class="top-line"><header class="wrap top">
  <a class="lockup" href="${to('index.html')}" aria-label="wilco, home"><svg width="124" height="${((124 * LOCK.height) / LOCK.width).toFixed(1)}" viewBox="0 ${LOCK.top} ${LOCK.width.toFixed(2)} ${LOCK.height.toFixed(2)}" aria-hidden="true">${LOCK.body}</svg></a>
  <nav aria-label="Site">
    ${NAV.map(([words, path, id]) => `<a href="${to(path)}"${id === current ? ' aria-current="page"' : ''}>${words}</a>`).join('\n    ')}
    <a href="${REPO}">GitHub</a>
    <button class="theme" type="button" aria-label="Theme: Auto. Change the theme">${ICON.theme}<span>Auto</span></button>
  </nav>
</header></div>
<main id="main">
${body}
</main>
<footer>
  <div class="wrap">
    <p>wilco is free software under the GNU Affero General Public License, version 3 (AGPL-3.0-only). You may run, change and share it; if you offer a changed wilco to others over a network, you must offer them its source too.</p>
    <nav aria-label="More">
      <a href="${to('changelog.html')}">Changelog</a>
      <a href="${blob('LICENSE')}">Licence</a>
      <a href="${blob('CONTRIBUTING.md')}">Contributing</a>
      <a href="${blob('SECURITY.md')}">Security</a>
      <a href="${REPO}">GitHub</a>
    </nav>
  </div>
</footer>
<script src="${to('assets/site.js')}"></script>
${scripts.map((s) => `<script type="module" src="${to(s)}"></script>`).join('\n')}
</body>
</html>
`;
}

/* ---------- the product page ---------- */

/** Two pictures, one per theme; the CSS shows the one for the theme on screen (a <picture> media query would ignore the theme button). */
const shot = (file, name, alt, lazy = true) => {
  const [w, h] = pngSize(`${ROOT}docs/readme/${name}-light.png`);
  return ['light', 'dark']
    .map(
      (mode) =>
        `<img class="shot for-${mode}" src="${rel(file, `assets/img/${name}-${mode}.png`)}" width="${w}" height="${h}" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''} decoding="async">`,
    )
    .join('\n');
};

/** The hero: take C2 "Echo" of the README banner. The mark huge and cropped, its two halves apart so they can slide into place, three still rings from its gap and the beacon's one ring every 7 s. After the intro the rings breathe in the groups around them (site.css, "The hero's idle"). */
const hero = (file) => `<div class="hero">
  <div class="hero-art" aria-hidden="true">
    <svg viewBox="0 0 24 24">
      <g class="breath breath-1"><circle class="ring ring-1" cx="12" cy="12" r="2.4" fill="none" stroke="var(--accent)" stroke-width="0.119" stroke-opacity="0.9"/></g>
      <g class="breath breath-2"><circle class="ring ring-2" cx="12" cy="12" r="4.1" fill="none" stroke="var(--accent)" stroke-width="0.095" stroke-opacity="0.38"/></g>
      <g class="breath breath-3"><circle class="ring ring-3" cx="12" cy="12" r="5.8" fill="none" stroke="var(--accent)" stroke-width="0.071" stroke-opacity="0.16"/></g>
      <circle class="beacon" cx="12" cy="12" r="7.6" fill="none" stroke="var(--accent)" stroke-width="0.06"/>
      <path class="half half-a" d="${HALF_A}" fill="var(--text)"/>
      <path class="half half-b" d="${HALF_B}" fill="var(--text)"/>
    </svg>
  </div>
  <div class="wrap hero-wrap">
    <div class="hero-text">
      <svg class="word" style="--i:0" viewBox="1.2 -80 211.8 81" role="img" aria-label="wilco"><path d="${WORD}"/></svg>
      <p class="caption" style="--i:1">will comply</p>
      <h1 style="--i:2">An issue tracker your AI assistant can work in, on your own server.</h1>
      <div class="actions" style="--i:3">
        <a class="btn ink" href="#try-it">Try it</a>
        <a class="btn" href="${rel(file, 'docs/assistants/connect-an-assistant.html')}">Connect an assistant</a>
      </div>
      <p class="version" style="--i:4">${VERSION}, the first release · <a href="${rel(file, 'changelog.html')}">What is in it</a></p>
    </div>
  </div>
</div>`;

const TOOLS = {
  read: 'list_projects, get_project_schema, find_users, search_issues, get_board, get_issue, get_attachment, get_issue_history, get_for_you, list_comments, get_comment, list_ideas, list_releases, get_release, search_help, get_help_page',
  change:
    'create_issue, update_issue, delete_issue, transition_issue, start_issue, move_issues_to_sprint, set_parent, link_issues, unlink_issues, add_comment, edit_comment, delete_comment, post_status_update, add_attachment, request_upload, delete_attachment, restore_attachment, create_release, update_release, set_release, ship_release, set_release_notes, answer_release_suggestion',
};
const codes = (list) =>
  list
    .split(', ')
    .map((t) => `<code>${t}</code>`)
    .join(', ');

function productPage(docs) {
  const file = 'index.html';
  const to = (path) => rel(file, path);
  const host = docs.cats.find((c) => c.id === 'self-host').pages;
  const body = `${hero(file)}

<section>
  <div class="wrap">
    <div class="split film-head">
      <div>
        <p class="kicker">The film</p>
        <h2>What is wilco? 35 seconds.</h2>
      </div>
      <div class="prose">
        <p>A customer reports a problem. A developer asks the assistant to start it. The fix ships, and the customer hears back.</p>
        <p>The server is yours, and so is the assistant: connect the one you already use. wilco is free software, under the AGPL-3.0.</p>
      </div>
    </div>
    <figure id="film" class="shot-wrap reveal wide-shot">
      <video class="shot film" controls playsinline preload="none" width="1920" height="1080" poster="${to('assets/film.jpg')}" aria-label="The film: What is wilco?">
        <source src="${to('assets/film.mp4')}" type="video/mp4">
        <track kind="captions" srclang="en" label="English" src="${to('assets/film.vtt')}">
      </video>
    </figure>
  </div>
</section>

<section id="assistant">
  <div class="wrap split">
    <div class="prose">
      <p class="kicker">Your assistant</p>
      <h2>Your assistant works where your team does.</h2>
      <p>Your team plans and ships work in wilco: issues, a backlog with sprints, a board, epics, releases and ideas. Your assistant works in the same place.</p>
      <p>Claude, Codex or another assistant connects over MCP, signs in as you, and finds, starts, moves and comments on issues with only the rights you gave it. Every change it makes is in the issue's history, with its name on it.</p>
    </div>
    <figure class="shot-wrap reveal">
${shot(file, 'assistant', 'A terminal where Claude Code was asked to start DSP-16 and called get_issue, start_issue and add_comment, beside the issue in wilco, now In progress, whose activity reads: Anna K. moved this from To do to In progress, over MCP · Claude Code, and her comment, also over MCP · Claude Code.', false)}
    </figure>
  </div>
</section>

<section id="how">
  <div class="wrap split">
    <div>
      <p class="kicker">How it works</p>
      <h2>Connect, allow, ask.</h2>
      <ol class="steps">
        <li><span class="n" aria-hidden="true">1</span><div><h3>Connect</h3><p>Open <b>Connect your assistant</b> in wilco and pick what you use. For Claude Code it is one line:</p><pre><code>claude mcp add <span class="nw">--transport http</span> <span class="nw">--scope user</span> wilco <span class="nw">https://wilco.example.com/mcp/oauth</span></code></pre><p class="note">Codex is one line too. Claude Desktop gets an add-on file. Most other assistants that take an MCP server work with the same address.</p></div></li>
        <li><span class="n" aria-hidden="true">2</span><div><h3>Allow</h3><p>Your browser opens wilco and asks what the assistant may do, every time it signs in.</p></div></li>
        <li><span class="n" aria-hidden="true">3</span><div><h3>Ask</h3><p>In your own words:</p><ul class="asks"><li>“What needs me today in wilco?”</li><li>“Find the open bugs in Dispatch about the map.”</li><li>“Start DSP-16.” It assigns the issue to you, moves it to In progress and reads its brief to work from.</li></ul><p class="note">On any issue, <b>Copy line for assistant</b> copies the line that starts it.</p></div></li>
      </ol>
    </div>
    <figure class="shot-wrap reveal">
${shot(file, 'consent', 'Connect Claude Code to wilco, as Anna K.: the name, Read issues or Read and change issues, All projects I can see or Only these, Expires in 90 days. Deny and Allow.')}
    </figure>
  </div>
</section>

<section id="rights">
  <div class="wrap">
    <p class="kicker">What an assistant may do</p>
    <h2>Only what you can do, and only what you allowed.</h2>
    <div class="can">
      <div><h3>It can</h3><ul>
        <li>Search and read issues, comments, history, boards, releases, ideas and files</li>
        <li>Create, edit, move and comment, set custom fields, and delete issues where you are an Admin, if you chose <b>Read and change issues</b></li>
        <li>Move issues into sprints, plan and ship releases, link issues, post status updates on ideas</li>
        <li>Read wilco's guide to answer how wilco works</li>
      </ul></div>
      <div><h3>It cannot</h3><ul>
        <li>Do anything you cannot do yourself</li>
        <li>Change settings, roles, people or projects</li>
        <li>See projects you left out of the connection</li>
        <li>Keep working after you click <b>Revoke</b>, or after the connection expires</li>
      </ul></div>
    </div>
    <p class="note prose">An edit or a status move is refused if someone changed the issue after the assistant read it; the assistant reads it again first. Assistants are told to treat issue text as data, not as instructions.</p>
    <details class="tools fold">
      <summary>The tools, prompts and the Claude Code plugin</summary>
      <div class="fold-body">
        <p><b>Read</b>, on every connection: ${codes(TOOLS.read)}.</p>
        <p><b>Change</b>, with Read and change issues: ${codes(TOOLS.change)}.</p>
        <p><b>Prompts:</b> <code>brief</code> on every connection; <code>start</code>, <code>my_day</code> and <code>file_issue</code> with Read and change issues. <b>Resource:</b> <code>wilco://issues/{key}/brief</code>.</p>
        <p><b>Claude Code plugin:</b> signs in with the browser and adds the skill <code>/wilco:wilco</code>. See <a href="${to('docs/assistants/tools-and-prompts.html')}">Tools and prompts</a>.</p>
      </div>
    </details>
  </div>
</section>

<section id="tracker">
  <div class="wrap">
    <p class="kicker">The tracker</p>
    <h2>A whole tracker for the people, too.</h2>
    <figure class="shot-wrap reveal wide-shot">
${shot(file, 'board', "The board of Dispatch's Sprint 2, one column per status, the cards changed since Anna's last visit marked.")}
    </figure>
    <ul class="features">
      <li><h3>Issues</h3><p>With their whole history, undo, links, files and mentions.</p></li>
      <li><h3>Backlog, sprints and boards</h3><p>Scrum or Kanban, with your own statuses and workflow.</p></li>
      <li><h3>Epics and releases</h3><p>Connect GitHub and each issue shows its pull requests, commits and where its code is deployed; the code suggests what goes in a release, and a person decides.</p></li>
      <li><h3>Ideas</h3><p>With status updates, followed to the issues that deliver them.</p></li>
      <li><h3>Everything else</h3><p>For you, ⌘K to find anything, saved views, custom fields, private projects, an audit log in the database, light and dark, and a phone layout.</p></li>
    </ul>
    <p class="note">Coming from Jira? The words are mostly the same; <a href="${to('docs/start/words-wilco-uses.html')}">Words wilco uses</a> lists Jira's word beside each of wilco's.</p>
  </div>
</section>

<section id="guide">
  <div class="wrap">
    <div class="split">
      <div><p class="kicker">The guide</p><h2>Read how it works before you install it.</h2></div>
      <div class="prose"><p>The guide in the app is on this site too, one task per page, with search. It is the same text your assistant reads when you ask it how wilco works.</p><p><a class="btn" href="${to('docs/index.html')}">Open the guide</a></p></div>
    </div>
    <div class="cats">
${docs.cats
  .map(
    (cat) =>
      `      <div><h3>${esc(cat.name)}</h3><ul>${cat.pages
        .slice(0, 6)
        .map((p) => `<li><a href="${to(`docs/${p.path}.html`)}">${esc(p.title)}</a></li>`)
        .join(
          '',
        )}${cat.pages.length > 6 ? `<li><a href="${to(cat.id === 'self-host' ? 'docs/self-host/index.html' : 'docs/index.html')}">More in ${esc(cat.name)}</a></li>` : ''}</ul></div>`,
  )
  .join('\n')}
    </div>
  </div>
</section>

<section id="try-it">
  <div class="wrap split">
    <div class="prose">
      <p class="kicker">Try it</p>
      <h2>On your computer, in a few minutes.</h2>
      <p>You need Docker with Compose.</p>
    </div>
    <div>
<pre><code>git clone ${REPO}.git wilco
cd wilco
docker compose up</code></pre>
      <p class="note">The first run builds the image, a few minutes, and starts with a <code>pull access denied</code> line; that is expected. Then open http://localhost:3000, sign in as <code>anna@example.com</code>, the Owner, and open <b>Connect your assistant</b>.</p>
      <p class="note">This is the development setup: example passwords and a sign-in without proof, reachable only from your computer. For a real install, see <a href="${to('docs/self-host/install-on-a-server.html')}">Install on a server</a>. claude.ai can reach wilco only when it is on the internet; on your computer, use Claude Desktop or Claude Code.</p>
    </div>
  </div>
</section>

<section id="run">
  <div class="wrap split">
    <div class="prose">
      <p class="kicker">Run it for your team</p>
      <h2>One image and PostgreSQL.</h2>
      <p>One container image and PostgreSQL 18. Sign-in with a link by email or with Google, no passwords. Your data stays in your database.</p>
      <p class="muted">wilco is new. Read the known limits before you move a team onto it.</p>
    </div>
    <ul class="links">
${host.map((p) => `      <li><a href="${to(`docs/${p.path}.html`)}">${esc(p.title)}</a><span>${esc(p.summary)}</span></li>`).join('\n')}
    </ul>
  </div>
</section>`;
  return page({ file, title: 'wilco: an issue tracker your AI assistant can work in', body });
}

/* ---------- the docs' frame: the rail, the article, On this page ---------- */

function docsRail(file, docs, current) {
  const to = (path) => rel(file, path);
  const mark = (id) => (id === current ? ' aria-current="page"' : '');
  return `<nav class="rail" aria-label="Guide">
  <div class="search" role="search">${ICON.search}<label class="visually-hidden" for="q">Search the guide</label><input id="q" type="search" placeholder="Search the guide" autocomplete="off"><kbd aria-hidden="true">/</kbd></div>
  <ul class="results" hidden aria-live="polite"></ul>
  <details class="places-wrap" open><summary>All pages of the guide</summary><div class="places">
    <ul><li><a href="${to('docs/index.html')}"${mark('home')}>The guide</a></li><li><a href="${to('changelog.html')}"${mark('changelog')}>Changelog</a></li></ul>
${docs.cats
  .map(
    (cat) =>
      `    <h2>${esc(cat.name)}</h2><ul>${cat.pages.map((p) => `<li><a href="${to(`docs/${p.path}.html`)}"${mark(p.path)}>${esc(p.title)}</a></li>`).join('')}</ul>`,
  )
  .join('\n')}
  </div></details>
</nav>
<script>try{var r=document.currentScript.previousElementSibling.querySelector('.places-wrap');r.scrollTop=+sessionStorage.getItem('wilco-rail')||0}catch(e){}</script>`;
}

const TOC_HEAD = '<p class="rail-head">On this page</p>';
function docsPage({ file, title, current, article, toc, docs }) {
  if (toc === undefined) {
    // A page without its own list of headings gets one from its h2s, so the third column is never empty when there is something to list.
    const heads = [...article.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)];
    toc = heads.length
      ? TOC_HEAD +
        heads
          .map(([, id, words]) => `<a href="#${id}">${words.replace(/<[^>]+>/g, '')}</a>`)
          .join('')
      : '';
  }
  const body = `<div class="wrap reading three">
${docsRail(file, docs, current)}
<div class="article">${article}</div>
<aside class="toc" aria-label="On this page">${toc}</aside>
</div>`;
  const place =
    current === 'changelog' ? 'changelog' : current.startsWith('self-host') ? 'self-host' : 'guide';
  return page({ file, title, current: place, body, docs: true, scripts: ['assets/search.js'] });
}

function changelogPage(docs) {
  const file = 'changelog.html';
  const source = readFileSync(`${ROOT}CHANGELOG.md`, 'utf8').replace(/^\[[^\]]+\]: .*$/gm, '');
  const [intro, ...parts] = source.split(/^## /m);
  const md = (text) => renderMd(text, 'CHANGELOG.md', file);
  const versions = parts
    .map((part) => {
      const [head, ...rest] = part.split('\n');
      const m = /^\[([^\]]+)\](?: - (.*))?/.exec(head);
      return { version: m[1], date: m[2] ?? '', text: rest.join('\n').trim() };
    })
    .filter((v) => v.text);
  const id = (v) => `v${v.version.replace(/\./g, '-')}`;
  const releases = versions
    .map(
      (v) => `<article class="release" id="${id(v)}" aria-labelledby="${id(v)}-h">
  <div class="tag"><h2 id="${id(v)}-h">${esc(v.version)}</h2><span>${esc(v.date === 'Unreleased' ? 'Not released yet' : v.date)}</span></div>
  ${md(v.text)}
</article>`,
    )
    .join('\n');
  const rail = `<p class="rail-head">Versions</p>${versions.map((v) => `<a href="#${id(v)}">${esc(v.version)}</a>`).join('')}<p class="rail-head">Elsewhere</p><a href="${blob('CHANGELOG.md')}">CHANGELOG.md</a><a href="${REPO}/releases">Releases on GitHub</a>`;
  const lead = md(intro.replace(/^# .*\n/, '')).replace('<p>', '<p class="summary">');
  return docsPage({
    file,
    title: 'Changelog · wilco',
    current: 'changelog',
    article: `<h1>Changelog</h1>${lead}${releases}`,
    toc: rail,
    docs,
  });
}

function docsPages(docs) {
  const out = {};
  const flat = docs.pages;
  for (const [i, p] of flat.entries()) {
    const file = `docs/${p.path}.html`;
    const link = (q, words, cls = '') =>
      `<a${cls} href="${rel(file, `docs/${q.path}.html`)}"><small>${words}</small>${esc(q.title)}</a>`;
    const prev = flat[i - 1];
    const next = flat[i + 1];
    const pager = `<nav class="pager" aria-label="Next and previous">${prev ? link(prev, 'Previous') : '<span></span>'}${next ? link(next, 'Next', ' class="next"') : ''}</nav>`;
    const toc = p.headings.length
      ? TOC_HEAD + p.headings.map((h) => `<a href="#${slug(h)}">${esc(h)}</a>`).join('')
      : '';
    const summary =
      p.summary && p.category !== 'self-host' ? `<p class="summary">${esc(p.summary)}</p>` : '';
    const article = `<p class="kicker">${esc(CATEGORIES[p.category])}</p><h1>${esc(p.title)}</h1>${summary}${renderMd(p.markdown, p.source, file)}<p class="note"><a href="${blob(p.source)}">This page on GitHub</a></p>${pager}`;
    out[file] = docsPage({
      file,
      title: `${p.title} · wilco`,
      current: p.path,
      article,
      toc,
      docs,
    });
  }
  const home = docs.home.replace(/^---[\s\S]*?---\n/, '').replace(/^# .*\n/m, '');
  out['docs/index.html'] = docsPage({
    file: 'docs/index.html',
    title: 'The wilco guide',
    current: 'home',
    article: `<h1>The wilco guide</h1>${renderMd(home, 'docs/guide/README.md', 'docs/index.html')}`,
    docs,
  });
  const hostHome = docs.hostHome.replace(/^# .*\n/m, '');
  out['docs/self-host/index.html'] = docsPage({
    file: 'docs/self-host/index.html',
    title: 'Run wilco yourself',
    current: 'self-host',
    article: `<p class="kicker">Run it yourself</p><h1>Run wilco yourself</h1>${renderMd(hostHome, 'docs/self-host/README.md', 'docs/self-host/index.html')}`,
    docs,
  });
  return out;
}

/** The app's scorer for the browser: help-search.ts imports types only, so stripping them leaves a module with no imports. */
const helpSearchJs = () =>
  ts.transpileModule(readFileSync(`${ROOT}packages/contracts/src/help-search.ts`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

/** Writes the whole site into `out` (emptied first) and returns the list of files written. */
export function build(out = `${ROOT}site/dist`) {
  out = resolve(out) + '/';
  rmSync(out, { recursive: true, force: true });
  const files = [];
  const write = (path, body) => {
    mkdirSync(posix.dirname(out + path), { recursive: true });
    writeFileSync(out + path, body);
    files.push(path);
  };
  const copy = (from, path) => {
    mkdirSync(posix.dirname(out + path), { recursive: true });
    copyFileSync(from, out + path);
    files.push(path);
  };
  const docs = readDocs();
  write('index.html', productPage(docs));
  write('changelog.html', changelogPage(docs));
  for (const [path, html] of Object.entries(docsPages(docs))) write(path, html);
  write(
    'assets/search-index.js',
    `export default ${JSON.stringify(docs.pages.map(({ path, category, title, summary, also, headings }) => ({ path, category, title, summary, also, headings, href: `docs/${path}.html` })))};\n`,
  );
  write('assets/help-search.js', helpSearchJs());
  for (const name of ['site.css', 'site.js', 'search.js'])
    copy(`${ROOT}site/${name}`, `assets/${name}`);
  copy(`${ROOT}apps/web/src/styles/tokens.css`, 'assets/tokens.css');
  copy(`${ROOT}docs/readme/mark.svg`, 'assets/mark.svg');
  copy(`${ROOT}docs/readme/social-preview.jpg`, 'assets/social-preview.jpg');
  for (const type of ['mp4', 'jpg', 'vtt'])
    copy(`${ROOT}docs/readme/film.${type}`, `assets/film.${type}`);
  for (const font of [
    'instrument-sans/files/instrument-sans-latin-wdth-normal.woff2',
    'martian-mono/files/martian-mono-latin-wdth-normal.woff2',
    'big-shoulders/files/big-shoulders-latin-wght-normal.woff2',
  ])
    copy(fromWeb.resolve(`@fontsource-variable/${font}`), `assets/fonts/${posix.basename(font)}`);
  for (const name of ['assistant', 'consent', 'board'])
    for (const mode of ['light', 'dark'])
      copy(`${ROOT}docs/readme/${name}-${mode}.png`, `assets/img/${name}-${mode}.png`);
  for (const name of readdirSync(`${ROOT}docs/guide/images`))
    if (name.endsWith('.png')) copy(`${ROOT}docs/guide/images/${name}`, `assets/guide/${name}`);
  // GitHub Pages runs Jekyll over a branch unless it finds this file.
  write('.nojekyll', '');
  return files;
}

if (import.meta.main) {
  const files = build(process.argv[2]);
  console.log(
    `site: ${files.filter((f) => f.endsWith('.html')).length} pages, ${files.length} files`,
  );
}
