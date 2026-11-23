import { use, icon, kbd, key, PEOPLE } from './kit.mjs';

const row = r => `<article class="row item" tabindex="0" data-key="${r.k}" aria-label="${r.k}, ${r.t}">
  <span class="grip">${icon('grip', 'i i-s')}</span>${use('s-' + (r.st || 'todo'), 14, 14, 'dial')}${use('y-' + r.y, 14, 14, 'ty')}${key(r.k)}
  <a class="t" href="issue.html" draggable="false">${r.t}</a>
  <span class="labels">${(r.l || []).map(l => `<span class="label">${l}</span>`).join('')}</span>
  ${use('p-' + r.p, 14, 14, 'pr')}<span class="size">${r.s}</span><span class="face" title="${PEOPLE[r.f]}">${use('f-' + r.f, 22)}</span>
</article>`;

const list = [
  { k: 'FLT-459', y: 'bug', p: 'highest', s: 'S', f: 'none', t: 'Service history skips the oil change done at the depot', l: ['fleet admin'] },
  { k: 'FLT-461', y: 'story', p: 'high', s: 'M', f: 'anna', t: 'Drivers see tomorrow\'s first stop the night before', l: ['driver app'] },
  { k: 'FLT-463', y: 'task', p: 'high', s: 'S', f: 'jan', t: 'Move the vehicle import to a background job', l: ['fleet admin'] },
  { k: 'FLT-464', y: 'bug', p: 'med', s: 'M', f: 'tom', t: 'Odometer photo upload fails on slow networks', l: ['driver app', 'offline'] },
  { k: 'FLT-466', y: 'task', p: 'med', s: 'L', f: 'none', t: 'Send the weekly fuel report by email on Monday morning', l: ['reports'] },
  { k: 'FLT-468', y: 'story', p: 'low', s: 'S', f: 'piotr', t: 'Dispatch can mark a stop as closed for the day', l: ['dispatch'] },
  { k: 'FLT-470', y: 'story', p: 'low', s: 'M', f: 'none', t: 'Fuel card PIN reminder in the driver app', l: ['driver app'] },
  { k: 'FLT-471', y: 'task', p: 'low', s: 'S', f: 'jan', t: 'Let fleet admins export vehicles as CSV', l: ['fleet admin'] },
];
const running = [
  { k: 'FLT-441', st: 'progress', y: 'bug', p: 'highest', s: 'M', f: 'piotr', t: 'Driver app loses the route after a call' },
  { k: 'FLT-438', st: 'review', y: 'task', p: 'med', s: 'M', f: 'jan', t: 'Import vehicles from a CSV file' },
  { k: 'FLT-452', st: 'todo', y: 'bug', p: 'high', s: 'M', f: 'jan', t: 'Fuel card report totals are off by one day' },
  { k: 'FLT-430', st: 'readyqa', y: 'task', p: 'med', s: 'M', f: 'tom', t: 'Send the delivery photo with the proof of delivery' },
];
const next = [
  { k: 'FLT-455', y: 'story', p: 'med', s: 'S', f: 'tom', t: "Show the depot's opening hours on the stop sheet" },
  { k: 'FLT-458', y: 'task', p: 'low', s: 'L', f: 'none', t: 'Let dispatch reassign a stop without calling the driver' },
];

export default {
  title: 'Backlog',
  nav: 'backlog',
  drag: true,
  css: `
.sheet{overflow:visible}
.shell{height:auto}
/* workspace grid: 12 columns, 24 gutter, fluid; list 8, sprints 4 (360 at 1440, the same as the reading side panel) */
.work{display:grid;grid-template-columns:repeat(8,minmax(0,1fr)) minmax(320px,360px);column-gap:24px;padding:16px 28px 40px;align-items:start}
.listp{grid-column:1/9}
.sprints{grid-column:9;display:flex;flex-direction:column;gap:12px}
.lh{display:flex;align-items:center;gap:8px;height:28px;margin:0 0 6px;padding:0 4px;font-weight:650;font-size:14px}
.lh small{font-weight:400;color:var(--text3);font-size:12.5px}
.lane{--st:var(--text2);transition:background-color .16s cubic-bezier(.2,0,0,1),box-shadow .16s cubic-bezier(.2,0,0,1)}
.rows{position:relative;background:var(--card);border-radius:14px;box-shadow:var(--sh-card);padding:4px;display:flex;flex-direction:column}
.rows [data-zone]{position:relative;display:flex;flex-direction:column}
.row{position:relative;display:grid;grid-template-columns:14px 14px 62px minmax(0,1fr) auto 14px 24px 22px;gap:10px;align-items:center;height:42px;padding:0 10px 0 6px;border-radius:9px;cursor:grab;user-select:none;-webkit-user-select:none;background:var(--card);transition:background-color .12s}
.row::before{content:"";position:absolute;left:10px;right:10px;top:0;height:1px;background:var(--hair)}
.row:first-child::before,.row:hover::before,.row:hover + .row::before{opacity:0}
.row:hover{background:var(--hover)}
.row .grip{color:var(--text4);opacity:0;transition:opacity .12s}
.row:hover .grip{opacity:1}
.row .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;cursor:inherit;-webkit-user-drag:none}
.row .t:hover{text-decoration:underline;text-decoration-color:var(--control);text-underline-offset:3px;cursor:pointer}
.row .labels{display:flex;gap:4px}
.row .size{justify-self:end}
.row:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
.cut{display:flex;align-items:center;gap:10px;height:34px;padding:0 12px;color:var(--text3);font-size:12.5px}
.cut::before,.cut::after{content:"";height:1px;flex:1;background:var(--hair2)}
/* compact rows inside sprint cards */
.sc .row,.row.compact{grid-template-columns:14px 58px minmax(0,1fr) 20px;height:36px;gap:8px;padding:0 6px}
.sc .row .grip,.sc .row .ty,.sc .row .labels,.sc .row .pr,.sc .row .size,.row.compact .grip,.row.compact .ty,.row.compact .labels,.row.compact .pr,.row.compact .size{display:none}
.sc .row .t,.row.compact .t{font-size:13px}
.sc .row .face svg,.row.compact .face svg{width:20px;height:20px}
.sc .row:not(.preview) .dial{display:block}
.listp .row .dial{display:none}
.listp .row.compact .dial{display:block}
.sc{position:relative;background:var(--card);border-radius:14px;box-shadow:var(--sh-card);padding:14px 14px 12px}
.sc header{display:flex;align-items:flex-start;gap:10px}
.sc h3{margin:0;font-size:15px;line-height:20px;font-weight:650}
.sc p{margin:2px 0 0;color:var(--text3);font-size:12.5px;line-height:18px}
.live{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:999px;font-size:12px;font-weight:650;box-shadow:inset 0 0 0 1px var(--chip-ring)}
.live i{width:6px;height:6px;border-radius:50%;background:var(--accent)}
.sc .meter{display:flex;gap:3px;align-items:flex-end;height:18px;margin:12px 0 2px}
.sc .meter i{flex:1;width:auto;height:10px;border-radius:2px}
.sc .meter i.now{height:16px}
.sc [data-zone]{position:relative;display:flex;flex-direction:column;margin:8px -6px 0;min-height:36px}
.sc [data-zone]:empty::after{content:"Drop issues here to plan them";display:grid;place-items:center;height:36px;color:var(--text3);font-size:12.5px;border-radius:8px;box-shadow:inset 0 0 0 1px var(--hair2)}
.sc footer{display:flex;align-items:center;gap:8px;margin-top:10px}
.sc footer .btn{height:30px;font-size:13px}
.sc.plan{background:transparent;box-shadow:inset 0 0 0 1.5px var(--hair2);display:flex;align-items:center;gap:12px}
.sc.plan p{margin:0;flex:1}
.lane.lit{box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--st) 55%,transparent),0 0 0 4px color-mix(in srgb,var(--st) 10%,transparent);background:color-mix(in srgb,var(--st) 4%,var(--card))}
.lane.lit .row:not(.preview){background:transparent}

/* drag states, the same language as the board */
body.dragging,body.dragging *{cursor:grabbing !important}
body.dragging .row:hover{background:var(--card)}
.row.ghost{background:repeating-linear-gradient(135deg,transparent 0 6px,var(--hover) 6px 7px);outline:1.5px dashed var(--control);outline-offset:-1.5px}
.row.ghost > *{visibility:hidden}
.row.ghost::before{display:none}
.row.ghost::after{content:attr(data-key) " was here, Esc puts it back";position:absolute;inset:0;display:grid;place-items:center;font-size:12.5px;color:var(--text3)}
.row.preview{background:var(--signal-soft);box-shadow:inset 0 0 0 1.5px var(--signal-ring);cursor:default;margin:3px 0}
.row.preview::before{display:none}
.row.preview > :not(.lands){opacity:.55}
.lands{position:absolute;top:50%;right:-6px;transform:translate(100%,-50%);height:18px;padding:0 7px;border-radius:6px;background:var(--accent);color:var(--on-accent);font-size:11px;font-weight:650;line-height:18px;white-space:nowrap}
.listp .lands{right:44px;transform:translateY(-50%)}
.sc .lands{top:-9px;right:8px;transform:none}
.row.lifted{position:fixed;z-index:70;margin:0;pointer-events:none;overflow:hidden;background:var(--card);transform:rotate(var(--tilt,0deg)) scale(var(--sc,1));transition:transform .16s cubic-bezier(.2,0,0,1),box-shadow .16s cubic-bezier(.2,0,0,1),width .18s cubic-bezier(.2,0,0,1)}
.row.lifted::before{display:none}
.row.lifted.up{--sc:1.02;--tilt:-.6deg;box-shadow:var(--sh-lift)}
.row.lifted.flying{transition:none}
.row.landed{animation:landed .7s cubic-bezier(.2,0,0,1)}
@keyframes landed{0%{box-shadow:inset 0 0 0 2px var(--accent)}100%{box-shadow:inset 0 0 0 2px transparent}}
[hidden]{display:none !important}

/* modal */
.scrim{position:fixed;inset:0;z-index:50;background:var(--scrim);display:none}
.scrim.on{display:block;animation:fade .2s cubic-bezier(.2,0,0,1) both}
.scrim.closing{animation:fadeout .14s cubic-bezier(.2,0,0,1) both}
.modal{position:absolute;left:calc(50% + 124px);top:88px;width:800px;transform:translateX(-50%);background:var(--card);border-radius:18px;box-shadow:var(--sh-pop),0 40px 80px -20px #0E142852;overflow:hidden;animation:rise .26s cubic-bezier(.34,1.32,.64,1) both}
.scrim.closing .modal{animation:sink .14s cubic-bezier(.2,0,0,1) both}
@keyframes rise{from{opacity:0;transform:translate(-50%,10px) scale(.97)}}
@keyframes sink{to{opacity:0;transform:translate(-50%,6px) scale(.98)}}
@keyframes fadeout{to{opacity:0}}
.mh{display:flex;align-items:center;gap:10px;padding:14px 14px 0 20px}
.proj{display:inline-flex;align-items:center;gap:8px;height:30px;padding:0 10px 0 6px;border-radius:8px;font-weight:600;box-shadow:inset 0 0 0 1px var(--hair2)}
.proj .i{width:12px;height:12px;color:var(--text3)}
.mh .crumb{color:var(--text3)}
.mb{display:grid;grid-template-columns:minmax(0,1fr) 264px}
.write{padding:18px 24px 20px 20px;display:flex;flex-direction:column}
.tin{display:block;width:100%;border:0;outline:0;background:transparent;padding:0;font-size:22px;line-height:30px;font-weight:600;caret-color:var(--accent)}
.tin::placeholder{color:var(--text4)}
.din{margin-top:14px;min-height:196px;flex:1;font-size:15px;line-height:24px;color:var(--text2)}
.din p{margin:0 0 8px}
.din ul{margin:0 0 8px;padding-left:20px}
.din code{font-family:'Martian Mono',monospace;font-stretch:87.5%;font-size:12.5px;padding:1px 5px;border-radius:5px;background:var(--lane)}
.mdhint{display:flex;align-items:center;gap:6px;color:var(--text3);font-size:12.5px}
.props{background:var(--sheet);box-shadow:inset 1px 0 0 var(--hair);padding:14px 12px}
.props h4{margin:0 0 6px;padding:0 8px;font-size:12.5px;font-weight:500;color:var(--text3)}
.pp{display:grid;grid-template-columns:72px 1fr auto;align-items:center;gap:8px;min-height:38px;padding:2px 8px;border-radius:9px;width:100%;text-align:left;transition:background-color .12s}
.pp:hover{background:var(--hover)}
.pp > span:first-child{color:var(--text3);font-size:13px}
.pp .v{display:flex;align-items:center;gap:7px;font-weight:550;flex-wrap:wrap;min-width:0}
.pp > .kbd{opacity:.0;transition:opacity .12s}
.pp:hover > .kbd,.pp:focus-visible > .kbd{opacity:1}
.mf{display:flex;align-items:center;gap:10px;padding:12px 14px 12px 20px;box-shadow:inset 0 1px 0 var(--hair)}
.tog{display:inline-flex;align-items:center;gap:10px;color:var(--text2);font-weight:500;cursor:pointer}
.tog input{appearance:none;width:32px;height:20px;border-radius:999px;background:var(--control);position:relative;margin:0;cursor:pointer;transition:background-color .18s}
.tog input::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0003;transition:transform .2s cubic-bezier(.3,1.3,.6,1)}
.tog input:checked{background:var(--ink)}
.tog input:checked::after{transform:translateX(12px)}
[data-theme=dark] .tog input:checked::after{background:var(--sheet)}
`,
  body: `<main class="sheet">
  <header class="phead">
    <div class="prow">
      <h1 class="display">Backlog</h1>
      <div class="ctx"><small>Top of the list is worked on next. Drag to reorder, or drop on a sprint.</small></div>
      <span class="grow"></span>
      <div class="seg" role="group" aria-label="Show"><button type="button" aria-pressed="true">Open</button><button type="button" aria-pressed="false">With done</button></div>
      <button class="btn primary" type="button" data-new>${icon('plus')}New issue${kbd('C')}</button>
    </div>
    <div class="frow">
      <label class="search">${icon('search', 'i i-s')}<span class="ph">Filter by title or key</span>${kbd('/')}</label>
      <div class="faces" role="group" aria-label="Assignee">
        <button type="button" title="Anna K.">${use('f-anna', 26)}</button><button type="button" title="Piotr">${use('f-piotr', 26)}</button><button type="button" title="Jan S.">${use('f-jan', 26)}</button><button type="button" title="Tom R.">${use('f-tom', 26)}</button>
      </div>
      <span class="sep"></span>
      <button class="chipf" type="button">Type${icon('down')}</button>
      <button class="chipf" type="button">Priority${icon('down')}</button>
      <button class="chipf" type="button">Label${icon('down')}</button>
      <span class="grow"></span>
      <span class="hint">${kbd('Alt', '↑', '↓')}<span>reorders,</span>${kbd('Alt', '→')}<span>sends to a sprint</span></span>
    </div>
  </header>
  <div class="work" id="board">
    <section class="listp">
      <h2 class="lh">Not in a sprint<small>highest priority first, then by age</small></h2>
      <div class="rows lane">
        <div data-zone="Not in a sprint">
${list.map(row).join('\n')}
        </div>
        <div class="cut">Below this line nobody has looked at it yet</div>
        ${row({ k: 'FLT-474', y: 'story', p: 'low', s: '?', f: 'none', t: 'Night mode for the stop sheet', l: [] }).replace('class="row item"', 'class="row"')}
      </div>
    </section>
    <aside class="sprints" aria-label="Sprints">
      <h2 class="lh">Sprints</h2>
      <section class="sc lane" data-compact>
        <header><div class="grow"><h3>Route stability</h3><p>Ends Fri 27 Nov, 5 days left</p></div><span class="live"><i></i>Running</span></header>
        <div class="meter" role="img" aria-label="Day 6 of 10"><i class="p"></i><i class="p"></i><i class="p"></i><i class="p"></i><i class="p"></i><i class="now"></i><i></i><i></i><i></i><i></i></div>
        <div data-zone="Route stability">
${running.map(row).join('\n')}
        </div>
        <footer><a class="btn ghost" href="board.html">Open the board</a><span class="grow"></span><button class="btn quiet" type="button">Finish sprint</button></footer>
      </section>
      <section class="sc lane" data-compact>
        <header><div class="grow"><h3>Depot handover</h3><p>Mon 30 Nov to Fri 11 Dec, not started</p></div></header>
        <div data-zone="Depot handover">
${next.map(row).join('\n')}
        </div>
        <footer><button class="btn quiet" type="button">Start sprint</button></footer>
      </section>
      <div class="sc plan">${icon('cal')}<p>Plan the sprint after, so the team knows what comes next.</p><button class="btn ghost" type="button">Plan</button></div>
    </aside>
  </div>
</main>
<div class="scrim" id="modal" aria-hidden="true">
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
  <div class="mh"><button class="proj" type="button">${use('t-flt', 20)}Fleet${icon('down')}</button><span class="crumb" id="mt">New issue</span><span class="grow"></span>${kbd('Esc')}<button class="iconbtn" type="button" aria-label="Close" data-cancel>${icon('x')}</button></div>
  <div class="mb">
    <div class="write">
      <input class="tin" id="tin" value="Fuel card report shows Sunday's fuel on Monday" aria-label="Title" placeholder="Title">
      <div class="din">
        <p>The weekly report puts every fill-up after 22:00 on the next day. Totals per driver are off for Sunday and Monday.</p>
        <ul><li>Card provider sends times in UTC</li><li>We group by the date in <code>local_day</code> before converting</li></ul>
        <p style="color:var(--text3)">Add steps, a screenshot or a log line</p>
      </div>
      <div class="mdhint"><span>Markdown works.</span>${kbd('⌘', 'B')}<span>bold,</span>${kbd('-')}<span>list,</span>${kbd('`')}<span>code</span></div>
    </div>
    <div class="props">
      <h4>Properties</h4>
      <button class="pp" type="button"><span>Type</span><span class="v">${use('y-bug')}Bug</span>${kbd('T')}</button>
      <button class="pp" type="button"><span>Priority</span><span class="v">${use('p-high')}High</span>${kbd('P')}</button>
      <button class="pp" type="button"><span>Size</span><span class="v"><span class="size">M</span><small style="color:var(--text3);font-weight:400">2 to 3 days</small></span>${kbd('Z')}</button>
      <button class="pp" type="button"><span>Assignee</span><span class="v">${use('f-jan', 22)}Jan S.</span>${kbd('A')}</button>
      <button class="pp" type="button"><span>Labels</span><span class="v"><span class="label">reports</span><span class="label">billing</span></span>${kbd('L')}</button>
      <button class="pp" type="button"><span>Sprint</span><span class="v">Route stability</span></button>
    </div>
  </div>
  <div class="mf">
    <label class="tog"><input type="checkbox" checked>Create another</label>
    <span class="grow"></span>
    <button class="btn ghost" type="button" data-cancel>Cancel</button>
    <button class="btn primary" type="button">Create issue${kbd('⌘', '↵')}</button>
  </div>
</div>
</div>`,
  js: `
const board = document.getElementById('board');
makeDrag({
  board, item: '.row.item', tilt: .5,
  accept: () => null,
  order: () => [...board.querySelectorAll('[data-zone]')],
  verb: z => z.dataset.zone === 'Not in a sprint' ? 'moved back to' : 'planned for',
  onMoved: (it, from, to) => { const d = it.querySelector('.dial use'); if (d && to.dataset.zone !== 'Route stability') d.setAttribute('href', '#s-todo'); },
});

// New issue: the button or C opens it; Escape, Cancel or the scrim close it; focus goes back.
const modal = document.getElementById('modal');
function openModal() {
  if (modal.classList.contains('on')) return;
  modal.classList.remove('closing'); modal.classList.add('on'); modal.setAttribute('aria-hidden', 'false');
  modal._back = document.activeElement;
  const t = document.getElementById('tin'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
  wilco.layers.push({ el: modal, close: closeModal });
}
function closeModal() {
  const i = wilco.layers.findIndex(l => l.el === modal); if (i > -1) wilco.layers.splice(i, 1);
  modal.setAttribute('aria-hidden', 'true');
  const done = () => { modal.classList.remove('on', 'closing'); };
  if (wilco.rm()) done(); else { modal.classList.add('closing'); setTimeout(done, 140); }
  if (modal._back && modal._back.focus) modal._back.focus();
}
document.addEventListener('click', e => { if (e.target.closest('[data-new]')) openModal(); if (e.target.closest('[data-cancel]')) closeModal(); });
modal.addEventListener('mousedown', e => { if (e.target === modal) closeModal(); });
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || wilco.typing(e) || wilco.layers.length || document.documentElement.dataset.drag !== 'idle') return;
  if (e.key === 'c' || e.key === 'C') { e.preventDefault(); openModal(); }
});
if (location.hash === '#new') openModal();
`,
};
