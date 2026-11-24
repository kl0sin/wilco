/* ===== recent issues: a client list like the project recents (wilco.recent-issues.<personId>, newest first, at most 5) ===== */
let RECENT = ['DSP-14', 'DPF-7', 'DSP-12', 'DSP-22', 'DSP-8'];
const remember = k => { RECENT = [k, ...RECENT.filter(x => x !== k)].slice(0, 5); };

/* ===== matching ===== */
const wordStart = (t, i) => i === 0 || /[\s\-/(“"']/.test(t[i - 1]);
// Rows the client has (pages, projects, actions): the whole text anywhere, or every word at a word start.
function matchLoose(text, q) {
  const t = text.toLowerCase(), at = t.indexOf(q);
  if (at >= 0) return { score: at === 0 ? 300 : wordStart(t, at) ? 230 : 120, ranges: [[at, at + q.length]] };
  const words = q.split(' ').filter(Boolean);
  if (words.length < 2) return null;
  const ranges = [];
  for (const w of words) {
    let from = 0, hit = -1;
    while ((from = t.indexOf(w, from)) >= 0) { if (wordStart(t, from)) { hit = from; break; } from++; }
    if (hit < 0) return null;
    ranges.push([hit, hit + w.length]);
  }
  return { score: 180, ranges: ranges.sort((a, b) => a[0] - b[0]) };
}
// Issue titles: what the API does, the title contains the text.
function matchTitle(text, q) {
  const at = text.toLowerCase().indexOf(q);
  return at < 0 ? null : { score: at === 0 ? 260 : wordStart(text.toLowerCase(), at) ? 200 : 110, ranges: [[at, at + q.length]] };
}
const KEY_RE = /^([a-z]{2,5})-(\d+)$/i;
const exactKey = s => { const m = s.match(KEY_RE); return m ? `${m[1]}-${m[2]}`.toUpperCase() : /^\d{1,6}$/.test(s) ? `${CUR}-${s}` : null; };
function keyHit(key, s) { // the typed part of a key, underlined; a bare number marks only its digits
  if (/^\d+$/.test(s)) { const d = key.indexOf('-') + 1; return key.startsWith(CUR + '-') && key.slice(d).startsWith(s) ? [[d, d + s.length]] : null; }
  return s.length >= 2 && key.toLowerCase().startsWith(s) ? [[0, s.length]] : null;
}

/* ===== the server, simulated: issue rows arrive after the client rows ===== */
// GET /projects/:key/issues?text=&limit=12: the title contains the text or the key starts with it, in rank order.
// The current project, or the project whose key prefix was typed. Plus GET /issues/:key for an exact key in any project (404 = missing or hidden).
const LATENCY = 260;
function serverSearch(raw) {
  const s = raw.trim(), pm = s.match(/^([a-z]{2,5})-/i);
  const proj = pm && PROJECTS[pm[1].toUpperCase()] ? pm[1].toUpperCase() : CUR;
  const text = /^\d+$/.test(s) ? `${CUR}-${s}` : s;
  const list = ISSUES.filter(i => i.proj === proj && (i.title.toLowerCase().includes(text.toLowerCase()) || i.key.startsWith(text.toUpperCase()))).slice(0, 12);
  const ek = exactKey(s);
  return { list, exact: ek ? byKey(ek) || null : undefined };
}
const needsServer = s => s.length >= 2 || !!exactKey(s);
let srch = { q: '', done: false, res: null }, srchT = 0;

/* ===== rows ===== */
const PAGE_DEFS = [['issues', 'Issues', k => `/projects/${k}`], ['backlog', 'Backlog', k => `/projects/${k}/backlog`], ['board', 'Board', k => `/projects/${k}/board`], ['members', 'Members', k => `/projects/${k}/members`], ['settings', 'Settings', k => `/projects/${k}/settings`]];
const curPage = () => ctx === 'issue' ? null : ctx;
const go = path => () => say('Would open ' + path);
const sprintName = i => i.sprint ? SPRINTS.find(s => s.n === i.sprint).name : 'Backlog';

function issueRow(i, extra = {}) {
  return {
    id: 'is-' + i.key, kind: 'iss', issue: i, key: i.key, label: i.title, icon: dial(i.status),
    meta: i.proj !== CUR ? `<span class="proj">${tile(i.proj)}<span class="nm">${PROJECTS[i.proj].name}</span></span>` : `<span class="nm">${face(i.who, 16)}</span>`,
    run: () => openIssue(i.key), ...extra,
  };
}
function openIssue(k) { remember(k); say('Would open /issues/' + k); }
function pageRows() {
  const out = [];
  for (const [pk, p] of Object.entries(PROJECTS)) for (const [id, label, path] of PAGE_DEFS) {
    const here = pk === CUR && id === curPage();
    out.push({ id: `pg-${pk}-${id}`, kind: 'page', label, sub: `in ${p.name}`, icon: ic(id), proj: pk, here, run: go(path(pk)) });
  }
  return out;
}
function projectRows() {
  const view = ctx === 'issue' ? '' : '/' + ctx; // switching project keeps the view, like the switcher
  return Object.entries(PROJECTS).map(([pk, p]) => ({ id: 'pr-' + pk, kind: 'proj', label: p.name, icon: tile(pk, 16), meta: `<span class="key">${pk}</span>`, kw: pk.toLowerCase() + ',project', proj: pk, here: pk === CUR, run: go(`/projects/${pk}${view}`) }));
}
function workspaceRows() {
  return [
    { id: 'w-projects', kind: 'page', label: 'Projects', icon: ic('projects'), kw: 'all projects', run: go('/') },
    { id: 'w-people', kind: 'page', label: 'People', icon: ic('people'), kw: 'users', run: go('/people') },
    { id: 'w-connect', kind: 'page', label: 'Connect your assistant', icon: ic('beacon'), kw: 'token,mcp', run: go('/connect') },
    { id: 'w-fields', kind: 'page', label: 'Custom fields', icon: ic('fields'), kw: 'fields', run: go('/settings/fields') },
    { id: 'w-newproj', kind: 'page', label: 'New project', icon: ic('projects'), kw: 'create project', run: go('/projects/new') },
  ];
}
function actionRows() {
  const a = [], i14 = byKey('DSP-14'), dark = document.documentElement.dataset.theme === 'dark';
  if (ctx === 'issue') a.push(
    { id: 'a-move', kind: 'act', label: `Move ${i14.key} to…`, icon: ic('arrow'), meta: `${dial(i14.status)}<span class="nm">${STATUS[i14.status]}</span>`, kw: 'status,transition,workflow,done,close,resolve', step: () => statusLevel(i14) },
    { id: 'a-assign', kind: 'act', label: `Assign ${i14.key} to…`, icon: ic('people'), meta: `${face(i14.who, 16)}<span class="nm">${i14.who ? PEOPLE[i14.who] : 'Nobody'}</span>`, kw: 'assignee,owner,person,take,me', step: () => peopleLevel(i14) },
    { id: 'a-sprint', kind: 'act', label: `Add ${i14.key} to a sprint…`, icon: ic('cal'), meta: `<span class="nm">${esc(sprintName(i14))}</span>`, kw: 'sprint,plan,backlog', step: () => sprintLevel(i14) },
    { id: 'a-copy', kind: 'act', label: 'Copy the line for your assistant', icon: ic('copy'), kw: 'clipboard,link,share', run: () => { try { navigator.clipboard.writeText(`${i14.key} ${i14.title}`).catch(() => {}); } catch (e) {} say(`Copied the line for ${i14.key}`); } },
    { id: 'a-edit', kind: 'act', label: 'Edit the description', icon: ic('edit'), kbd: 'E', kw: 'write,text', run: () => say(`Would open the description editor on ${i14.key}`) },
  );
  a.push({ id: 'a-new', kind: 'act', label: 'New issue', sub: 'in Dispatch', icon: ic('plus'), kbd: ctx === 'issue' ? '' : 'C', kw: 'create,add,bug,task,story', boost: 40, run: () => say('Would open New issue in Dispatch') });
  if (ctx === 'backlog') a.push({ id: 'a-plan', kind: 'act', label: 'Plan a sprint', sub: 'in Dispatch', icon: ic('calplus'), kw: 'new sprint,sprint', run: () => say('Would open Plan a sprint on the backlog') });
  // destructive and session rows: only when typed, and only by their own words
  a.push({ id: 'a-end', kind: 'act', label: 'End Route stability now…', icon: ic('flag'), meta: '<span class="nm">5 days early</span>', kw: 'end sprint,finish sprint,complete sprint,close sprint', kwOnly: true, step: endLevel });
  a.push({ id: 'a-theme', kind: 'act', label: `Switch to the ${dark ? 'light' : 'dark'} theme`, icon: ic(dark ? 'sun' : 'moon'), kw: 'theme,dark,light,appearance', run: () => setTheme(dark ? 'light' : 'dark') });
  a.push({ id: 'a-out', kind: 'act', label: 'Sign out', icon: ic('out'), kw: 'log out,logout', run: () => say('Would sign out and open /sign-in') });
  return a;
}
const byIds = (rows, ids) => ids.map(id => rows.find(r => r.id === id)).filter(Boolean);

/* ===== ranking for a typed query ===== */
function scoreRow(e, s) {
  if (e.kind === 'iss') {
    const i = e.issue, ek = exactKey(s);
    if (ek && i.key === ek) return { score: 10000, kr: keyHit(i.key, s) || [[0, i.key.length]], ranges: [] };
    const kr = keyHit(i.key, s), m = s.length >= 2 ? matchTitle(i.title, s) : null;
    if (!kr && !m) return null;
    const score = (kr ? 520 - i.key.length * 4 : m.score) + (i.status !== 'done' ? 18 : 0) + (RECENT.includes(i.key) ? 45 : 0) + (i.proj === CUR ? 8 : 0);
    return { score, kr: kr || [], ranges: m && !kr ? m.ranges : [] };
  }
  const kws = (e.kw || '').split(',').filter(Boolean);
  if (e.kwOnly) return s.length >= 3 && kws.some(k => k.split(' ').some(w => w.startsWith(s)) || k.startsWith(s)) ? { score: 150, ranges: [] } : null;
  let m = matchLoose(e.label + (e.sub ? ' ' + e.sub : ''), s);
  if (!m && s.length >= 2 && kws.some(k => k.startsWith(s))) m = { score: 90, ranges: [] };
  if (!m) return null;
  const score = m.score + ({ proj: 60, page: 45, act: 25 }[e.kind] || 0) + (e.proj === CUR ? 20 : 0) + (e.boost || 0) - (e.kind === 'proj' && e.here ? 40 : 0);
  return { score, ranges: m.ranges };
}

function rootLevel() {
  return {
    crumb: null, placeholder: () => innerWidth < 600 ? 'Search or jump to' : 'Search Dispatch, or jump anywhere', scope: 'Titles in Dispatch, keys anywhere',
    build(q) {
      const s = q.trim().toLowerCase().replace(/\s+/g, ' ');
      const pages = pageRows(), projects = projectRows(), acts = actionRows(), ws = workspaceRows();
      if (!s) {
        const recent = RECENT.filter(k => !(ctx === 'issue' && k === 'DSP-14')).slice(0, 4).map(k => issueRow(byKey(k)));
        const bare = r => ({ ...r, sub: '' }); // under the Dispatch label the rows drop their "in Dispatch"
        const dsp = pages.filter(p => p.proj === CUR).map(bare);
        const g = [];
        if (ctx === 'issue') {
          const i14 = byKey('DSP-14');
          g.push({ label: `${keyHtml(i14.key)}<em>${esc(i14.title)}</em>`, items: byIds(acts, ['a-move', 'a-assign', 'a-sprint', 'a-copy', 'a-edit']) });
          g.push({ label: 'Recent', items: recent });
          g.push({ label: 'Dispatch', items: [...byIds(acts, ['a-new']).map(bare), ...dsp] });
        } else {
          g.push({ label: 'Dispatch', items: [...byIds(acts, ['a-new', 'a-plan']).map(bare), ...dsp] });
          g.push({ label: 'Recent', items: recent });
        }
        g.push({ label: 'Other projects', items: projects.filter(p => !p.here) });
        g.push({ label: 'General', items: [...byIds(acts, ['a-theme']), ...byIds(ws, ['w-connect'])] });
        return { groups: g };
      }
      const raw = q.trim(), ek = exactKey(raw);
      const client = [...pages, ...projects, ...ws, ...acts, ...RECENT.map(k => issueRow(byKey(k)))];
      const out = [];
      for (const e of client) { const m = scoreRow(e, s); if (m) out.push({ ...e, ...m }); }
      const waiting = needsServer(raw) && !(srch.done && srch.q === q);
      if (!waiting && srch.res) {
        for (const i of srch.res.list) if (!out.some(o => o.id === 'is-' + i.key)) { const m = scoreRow(issueRow(i), s); if (m) out.push({ ...issueRow(i), ...m }); }
        const x = srch.res.exact;
        if (x && !out.some(o => o.id === 'is-' + x.key)) out.push({ ...issueRow(x), score: 10000, kr: [[0, x.key.length]], ranges: [] });
      }
      if (waiting && ek && !out.some(o => o.id === 'is-' + ek)) // an exact key is a row at once, so a fast Enter opens it
        out.push({ id: 'lk-' + ek, kind: 'iss', pending: true, key: ek, kr: [], label: 'Looking up this key…', icon: ic('search'), score: 9999, run: () => openIssue(ek) });
      out.sort((a, b) => b.score - a.score);
      let n = 0;
      const rows = out.filter(r => r.kind !== 'iss' || ++n <= 12);
      const missing = !waiting && ek && srch.res && srch.res.exact === null;
      const said = raw.length > 40 ? raw.slice(0, 40) + '…' : raw;
      if (missing) {
        return { groups: [{ items: rows.length ? rows : [newTitled(said)] }], pre: false,
          msg: `<b>No ${esc(ek)}</b>It does not exist, or you cannot see it.`, say: `No ${ek}. It does not exist, or you cannot see it.` };
      }
      if (!rows.length && waiting) return { groups: [], msg: 'Searching titles in Dispatch…', waiting: true };
      if (!rows.length) return { groups: [{ items: [newTitled(said)] }], msg: `<b>Nothing matches “${esc(said)}”</b>Issue titles are searched in Dispatch. A full key, like <span class="key">DPF-<b>7</b></span>, opens an issue from any project.`, say: `Nothing matches ${said}.` };
      return { groups: [{ items: rows }], waiting };
    },
  };
}
const newTitled = t => ({ id: 'a-newtitled', kind: 'act', label: `New issue “${t}”`, sub: 'in Dispatch', icon: ic('plus'), run: () => say(`Would open New issue in Dispatch with the title “${t}”`) });

/* ===== second steps: everything that changes data goes through one ===== */
function pick(rows, q) {
  const s = q.trim().toLowerCase();
  if (!s) return rows;
  return rows.map((e, i) => { const m = matchLoose(e.label + (e.sub ? ' ' + e.sub : ''), s); return m && { ...e, ranges: m.ranges, score: m.score, i }; })
    .filter(Boolean).sort((a, b) => b.score - a.score || a.i - b.i);
}
function moveRun(issue, st, res) {
  issue.status = st; renderPage();
  say(`Moved ${issue.key} to ${STATUS[st]}${res ? ', ' + res : ''}`, `POST /issues/${issue.key}/transition`);
}
function statusLevel(issue) {
  const flow = PROJECTS[issue.proj].flow, at = flow.indexOf(issue.status), ok = allowed(issue);
  // forward first, so the preselected row is the next step the workflow allows; Done next; backwards last
  const order = [...flow.filter((s, i) => i > at && ok.has(s) && s !== 'done'), ...(ok.has('done') ? ['done'] : []), ...flow.filter((s, i) => i < at && ok.has(s))];
  const row = s => ({ id: 'st-' + s, label: STATUS[s], icon: dial(s), meta: s === 'done' ? 'Asks for a resolution' : flow.indexOf(s) < at ? 'Back a step' : '', step: s === 'done' ? () => resolutionLevel(issue) : null, run: () => moveRun(issue, s) });
  const locked = flow.filter(s => s !== issue.status && !ok.has(s)).map(s => ({ id: 'st-' + s, label: STATUS[s], icon: dial(s), meta: ic('lock'), disabled: true }));
  return {
    crumb: `Move ${issue.key} to`, placeholder: () => 'Pick a status', enter: 'choose', scope: `Now ${STATUS[issue.status]}`,
    build: q => ({ groups: [
      { label: `From ${STATUS[issue.status]}, the workflow allows`, items: pick(order.map(row), q) },
      { label: `Not from ${STATUS[issue.status]}`, items: pick(locked, q) },
    ] }),
  };
}
function resolutionLevel(issue) {
  const rows = RESOLUTIONS.map(r => ({ id: 'res-' + r.replace(/\W/g, ''), label: r, icon: dial('done'), run: () => moveRun(issue, 'done', r) }));
  return { crumb: 'Done', placeholder: () => 'Pick a resolution', enter: 'choose', scope: 'Done asks how it ended', build: q => ({ groups: [{ label: 'Resolution', items: pick(rows, q) }] }) };
}
function assign(issue, p) {
  issue.who = p; renderPage();
  say(p ? `Assigned ${issue.key} to ${p === ME ? 'you' : PEOPLE[p]}` : `${issue.key} is unassigned`, `PATCH /issues/${issue.key}`);
}
function peopleLevel(issue) {
  const order = [ME, ...Object.keys(PEOPLE).filter(p => p !== ME)].filter(p => p !== issue.who);
  const rows = order.map(p => ({ id: 'p-' + p, label: PEOPLE[p], sub: p === ME ? '(you)' : '', icon: face(p, 20), run: () => assign(issue, p) }));
  if (issue.who) rows.push({ id: 'p-none', label: 'Nobody', sub: '(unassign)', icon: face(null, 20), run: () => assign(issue, null) });
  return { crumb: `Assign ${issue.key} to`, placeholder: () => 'Find a person', enter: 'choose', scope: `Now ${issue.who ? PEOPLE[issue.who] : 'nobody'}`,
    build: q => ({ groups: [{ label: 'People who can read Dispatch', items: pick(rows, q) }] }) };
}
function plan(issue, s) {
  issue.sprint = s ? s.n : null; renderPage();
  say(s ? `Added ${issue.key} to ${s.name}` : `Moved ${issue.key} to the backlog`, 'POST /projects/DSP/order');
}
function sprintLevel(issue) {
  const rows = SPRINTS.filter(s => s.n !== issue.sprint).map(s => ({ id: 'sp-' + s.n, label: s.name, sub: `Sprint ${s.n}`, icon: ic('cal'), meta: s.meta, run: () => plan(issue, s) }));
  if (issue.sprint) rows.push({ id: 'sp-none', label: 'Backlog', sub: 'no sprint', icon: ic('backlog'), meta: 'Take it out of the sprint', run: () => plan(issue, null) });
  return { crumb: `Add ${issue.key} to`, placeholder: () => 'Pick a sprint', enter: 'choose', scope: `Now in ${sprintName(issue)}`,
    build: q => ({ groups: [{ label: 'Open sprints in Dispatch', items: pick(rows, q) }] }) };
}
function endLevel() {
  const open = ISSUES.filter(i => i.sprint === 7 && i.status !== 'done').length;
  // the safe choice comes first and is the one Enter takes
  const rows = [
    { id: 'end-no', label: 'Keep it running', icon: ic('x'), meta: 'Ends Fri 27 Nov', keepOpen: true, run: () => back() },
    { id: 'end-yes', label: 'End Route stability now', icon: ic('flag'), meta: `${open} issues still open`, run: () => say('Would end Route stability', 'POST /projects/DSP/sprints/7/end') },
  ];
  return { crumb: 'End Route stability', placeholder: () => 'Confirm', enter: 'choose', scope: '5 days left',
    build: q => ({ groups: [{ label: 'Route stability has 5 days left', items: pick(rows, q) }] }) };
}

/* ===== the menu ===== */
const scrim = $('#scrim'), pos = $('#pos'), cmdk = $('#cmdk'), input = $('#q'), list = $('#list'), lb = $('#lb');
let stack = [], flat = [], built = {}, backTo = null, announceT = 0;
const isOpen = () => pos.classList.contains('on');
const topL = () => stack[stack.length - 1];

function open() {
  if (isOpen()) { input.focus(); return; }
  closeSide();
  backTo = document.activeElement !== document.body ? document.activeElement : null;
  stack = [rootLevel()]; input.value = ''; srch = { q: '', done: false, res: null };
  scrim.classList.add('on'); pos.classList.add('on');
  $('#shell').inert = true;
  render('open'); input.focus();
}
function close() {
  if (!isOpen()) return;
  clearTimeout(srchT);
  scrim.classList.remove('on'); pos.classList.remove('on');
  $('#shell').inert = false; $('#live').textContent = '';
  const t = backTo && backTo.isConnected && backTo.checkVisibility() ? backTo : innerWidth < 900 ? document.querySelector('.top [data-cmdk-open]') : $('#jump');
  backTo = null; t.focus();
}

function render(reason) {
  const L = topL(), q = input.value;
  built = L.build(q);
  flat = [];
  let html = '';
  (built.groups || []).filter(g => g.items.length).forEach((g, gi) => {
    const rows = g.items.map(it => { it.idx = flat.length; flat.push(it); return rowHtml(it); }).join('');
    html += g.label ? `<div role="group" aria-labelledby="gl${gi}"><div class="gl" id="gl${gi}" aria-hidden="true">${g.label}</div>${rows}</div>` : rows;
  });
  lb.className = 'view' + (reason === 'fwd' ? ' fwd' : reason === 'bwd' ? ' bwd' : '');
  lb.innerHTML = `<div class="hl" id="hl" aria-hidden="true"></div>${html}`;
  $('#cm-msg').innerHTML = built.msg || '';
  // the input row: a Back button and a flat breadcrumb inside a step, the search glyph at the root
  const lv = stack.length;
  $('#lead').innerHTML = lv > 1 ? `<button class="back" type="button" data-back aria-label="Back" aria-keyshortcuts="Escape">${ic('left')}</button>` : ic('search');
  $('#crumbsIn').innerHTML = stack.slice(1).map(l => `<span>${esc(l.crumb)}</span>`).join(`<svg class="i csep" aria-hidden="true"><use href="#i-right"/></svg>`);
  input.placeholder = L.placeholder();
  input.setAttribute('aria-label', lv > 1 ? `${stack.slice(1).map(l => l.crumb).join(', ')}: ${L.placeholder()}` : 'Search or jump to');
  $('#cm-scope').textContent = L.scope;
  $('#escHint').textContent = lv > 1 ? 'back' : q ? 'clear' : 'close';
  // the selection: an id, so rows that arrive later never move it
  const firstOk = () => { const f = flat.find(x => !x.disabled); return f ? f.id : null; };
  let want;
  if (reason === 'async') {
    want = L.selId;
    if (want && want.startsWith('lk-')) want = flat.some(x => x.id === 'is-' + want.slice(3)) ? 'is-' + want.slice(3) : null;
    else if (want && !flat.some(x => x.id === want)) want = null;
    if (!want && !L.touched && built.pre !== false) want = firstOk();
  } else if (reason === 'bwd') want = flat.some(x => x.id === L.selId) ? L.selId : firstOk();
  else want = built.pre === false ? null : firstOk();
  if (reason !== 'async') list.scrollTop = 0;
  select(want, { animate: false, scroll: reason !== 'async' });
  announce(reason);
}
function rowHtml(it) {
  const label = it.kind === 'iss' ? hiText(it.label, it.ranges) : twoPart(it);
  return `<div class="r${it.kind === 'iss' ? ' iss' : ''}${it.pending ? ' pending' : ''}" role="option" id="o-${it.id}" data-i="${it.idx}" aria-selected="false"${it.disabled ? ' aria-disabled="true"' : ''}${it.kbd ? ` aria-keyshortcuts="${it.kbd}"` : ''}>`
    + `<span class="ic" aria-hidden="true">${it.icon || ''}</span>${it.kind === 'iss' ? keyHtml(it.key, it.kr) : ''}<span class="t">${label}</span>`
    + `${it.meta ? `<span class="m">${it.meta}</span>` : ''}${it.here ? '<span class="cur">Current</span>' : ''}${it.kbd ? `<span class="kbd" aria-hidden="true">${it.kbd}</span>` : ''}`
    + `<span class="end" aria-hidden="true">${it.step ? ic('right') : ''}</span></div>`;
}
function hiText(text, rs) {
  if (!rs || !rs.length) return esc(text);
  let out = '', last = 0;
  for (const [a, b] of rs) { out += esc(text.slice(last, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>'; last = b; }
  return out + esc(text.slice(last));
}
function twoPart(it) {
  const r = it.ranges || [], n = it.label.length;
  const a = hiText(it.label, r.filter(([s]) => s < n).map(([s, e]) => [s, Math.min(e, n)]));
  if (!it.sub) return a;
  const b = hiText(it.sub, r.filter(([, e]) => e > n + 1).map(([s, e]) => [Math.max(0, s - n - 1), e - n - 1]));
  return `${a} <span class="sub">${b}</span>`;
}
function select(id, { animate = true, scroll = true } = {}) {
  const L = topL(), rows = lb.querySelectorAll('.r'), h = $('#hl');
  const i = flat.findIndex(x => x.id === id);
  L.selId = i >= 0 ? id : null;
  rows.forEach(r => r.setAttribute('aria-selected', String(+r.dataset.i === i)));
  const row = rows[i], it = flat[i];
  if (!row) { input.removeAttribute('aria-activedescendant'); h.style.opacity = 0; $('#enterHint').textContent = 'open'; return; }
  input.setAttribute('aria-activedescendant', row.id);
  $('#enterHint').textContent = it.here ? 'close' : it.step ? 'next step' : (it.kind === 'iss' || it.kind === 'page' || it.kind === 'proj') ? 'open' : (topL().enter || 'run');
  if (!animate) h.style.transition = 'none';
  h.style.transform = `translateY(${row.offsetTop}px)`;
  h.style.opacity = 1;
  if (!animate) { void h.offsetWidth; h.style.transition = ''; }
  if (scroll) {
    const lr = list.getBoundingClientRect(), rr = row.getBoundingClientRect();
    const first = row.parentElement.querySelector('.r') === row && row.parentElement !== lb;
    if (rr.top - (first ? 26 : 4) < lr.top) list.scrollTop -= lr.top - rr.top + (first ? 26 : 4);
    else if (rr.bottom + 8 > lr.bottom) list.scrollTop += rr.bottom + 8 - lr.bottom;
  }
}
function moveSel(d) {
  const L = topL(), n = flat.length; if (!n) return;
  L.touched = true;
  let i = flat.findIndex(x => x.id === L.selId); if (i < 0) i = d > 0 ? -1 : n;
  for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!flat[i].disabled) return select(flat[i].id); }
}
function runSel() {
  const it = flat.find(x => x.id === topL().selId);
  if (!it) { if (built.waiting) $('#live').textContent = 'Still searching'; return; }
  if (it.disabled) return;
  if (it.here) return close();
  if (it.step) return push(it.step());
  it.run && it.run();
  if (!it.keepOpen) close();
}
function push(level) {
  const L = topL(); L.q = input.value;
  stack.push(level); input.value = ''; render('fwd');
}
function back() {
  if (stack.length < 2) return;
  stack.pop();
  input.value = topL().q || ''; render('bwd');
  input.focus(); input.setSelectionRange(input.value.length, input.value.length);
}
function announce(reason) {
  clearTimeout(announceT);
  announceT = setTimeout(() => {
    if (built.waiting && !flat.length) return;
    const n = flat.filter(x => !x.disabled).length;
    let t = built.say || (n === 1 ? '1 result' : n ? `${n} results` : 'No results');
    if (reason === 'fwd' || reason === 'bwd') t = `${input.getAttribute('aria-label')}. ${t}`;
    $('#live').textContent = t;
  }, reason === 'open' ? 500 : 300);
}

input.addEventListener('input', () => {
  const L = topL(), q = input.value;
  L.touched = false;
  if (stack.length === 1) {
    clearTimeout(srchT);
    const s = q.trim();
    srch = { q, done: false, res: null };
    if (needsServer(s)) srchT = setTimeout(() => {
      if (input.value !== q || stack.length !== 1) return;
      srch = { q, done: true, res: serverSearch(q) };
      render('async');
    }, LATENCY);
  }
  render('input');
});
input.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moveSel(e.key === 'ArrowDown' ? 1 : -1); }
  else if (e.key === 'Enter') { e.preventDefault(); runSel(); }
  else if (e.key === 'Backspace' && !input.value && stack.length > 1 && !e.repeat) { e.preventDefault(); back(); }
});
cmdk.addEventListener('keydown', e => {
  if (e.key === 'Escape') { // a step goes back, then the text clears, then the menu closes
    e.preventDefault(); e.stopPropagation();
    if (stack.length > 1) back();
    else if (input.value) { input.value = ''; input.dispatchEvent(new Event('input')); }
    else close();
  } else if (e.key === 'Tab') { // focus stays in the dialog: the field, Back in a step, Close on touch
    const f = [...cmdk.querySelectorAll('input,button')].filter(b => b.offsetParent !== null);
    const i = f.indexOf(document.activeElement);
    e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
});
lb.addEventListener('mousemove', e => {
  if (!e.movementX && !e.movementY) return; // rows moving under a resting pointer are not a choice
  const r = e.target.closest('.r');
  if (r && r.getAttribute('aria-disabled') !== 'true' && flat[+r.dataset.i].id !== topL().selId) { topL().touched = true; select(flat[+r.dataset.i].id, { scroll: false }); }
});
lb.addEventListener('click', e => { const r = e.target.closest('.r'); if (r && r.getAttribute('aria-disabled') !== 'true') { select(flat[+r.dataset.i].id, { scroll: false }); runSel(); } });
cmdk.addEventListener('mousedown', e => { if (e.target !== input && !e.target.closest('button')) e.preventDefault(); });
cmdk.addEventListener('click', e => {
  if (e.target.closest('[data-back]')) back();
  else if (e.target.closest('#closeb')) close();
});
scrim.addEventListener('mousedown', close);
pos.addEventListener('mousedown', e => { if (e.target === pos) close(); });

/* ===== shell wiring ===== */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelectorAll('[data-theme-toggle]').forEach(b => b.setAttribute('aria-label', `Switch to the ${t === 'dark' ? 'light' : 'dark'} theme`));
}
function closeSide() { $('#shell').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false'); }
document.addEventListener('click', e => {
  if (e.target.closest('[data-theme-toggle]')) { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); if (isOpen()) { stack[0] = Object.assign(rootLevel(), { q: stack[0].q, selId: stack[0].selId }); if (stack.length === 1) render('bwd'); input.focus(); } }
  if (e.target.closest('[data-cmdk-open]')) open();
  const c = e.target.closest('[data-ctx]');
  if (c) { ctx = c.dataset.ctx; renderPage(); if (isOpen()) { stack = [rootLevel()]; input.value = ''; srch = { q: '', done: false, res: null }; render('open'); input.focus(); } }
  if (e.target.closest('#menuBtn')) { const s = $('#shell').classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', s); }
  if (e.target.closest('.nav a')) e.preventDefault();
  if ($('#shell').classList.contains('open') && !e.target.closest('.side') && !e.target.closest('#menuBtn')) closeSide();
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); isOpen() ? close() : open(); return; }
  if (e.key === 'Escape' && $('#shell').classList.contains('open')) { closeSide(); $('#menuBtn').focus(); return; }
  // the two single-key shortcuts the app has today, outside fields and menus only
  const t = e.target;
  if (isOpen() || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || (t.closest && t.closest('input,textarea,[contenteditable]'))) return;
  if (e.key === 'c' && ctx !== 'issue') say('Would open New issue in Dispatch');
  if (e.key === 'e' && ctx === 'issue') say('Would open the description editor on DSP-14');
});
if (!MAC) document.querySelectorAll('[data-mod]').forEach(k => k.textContent = 'Ctrl K');
else document.querySelectorAll('[data-mod]').forEach(k => k.innerHTML = '<span class="sym">⌘</span>K');
addEventListener('resize', () => { if (isOpen()) input.placeholder = topL().placeholder(); });

renderPage();
open();
window.cmdk = { open, close, setTheme, get stack() { return stack; }, get sel() { return topL().selId; } };
</script>
</body>
</html>
