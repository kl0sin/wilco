import { card, use, icon, kbd, STATUS } from './kit.mjs';

const cols = {
  todo: [
    { k: 'FLT-452', y: 'bug', p: 'high', s: 'M', f: 'jan', t: 'Fuel card report totals are off by one day', l: ['reports', 'billing'], w: '<b>Jan S.</b> reported it today' },
    { k: 'FLT-455', y: 'story', p: 'med', s: 'S', f: 'tom', t: "Show the depot's opening hours on the stop sheet", l: ['driver app'], w: '<b>Anna K.</b> added it Thu' },
    { k: 'FLT-458', y: 'task', p: 'low', s: 'L', f: 'none', t: 'Let dispatch reassign a stop without calling the driver', l: ['dispatch'], w: 'Nobody has picked it up' },
    { k: 'FLT-460', y: 'task', p: 'med', s: 'S', f: 'anna', t: 'Warn dispatch when a van is over its weight limit', l: ['dispatch'], w: '<b>Tom R.</b> added it Mon' },
  ],
  progress: [
    { k: 'FLT-441', y: 'bug', p: 'highest', s: 'M', f: 'piotr', t: 'Driver app loses the route after a call', l: ['driver app', 'navigation'], w: '<b>Piotr</b> picked it up Tue' },
    { k: 'FLT-447', y: 'task', p: 'high', s: 'L', f: 'piotr', t: "Keep the day's stops on the phone for offline mode", l: ['offline', 'driver app'], w: '<b>Piotr</b> pushed 40 min ago' },
    { k: 'FLT-450', y: 'bug', p: 'highest', s: 'S', f: 'tom', t: 'Sign-off screen accepts an empty signature', l: ['driver app'], w: '<b>Tom R.</b> started it today' },
  ],
  review: [
    { k: 'FLT-438', y: 'task', p: 'med', s: 'M', f: 'jan', t: 'Import vehicles from a CSV file', l: ['fleet admin'], w: '<b>Jan S.</b> asked at 11:20' },
    { k: 'FLT-436', y: 'task', p: 'low', s: 'S', f: 'anna', t: 'Round arrival times to the nearest five minutes', l: ['eta'], w: '<b>Anna K.</b> replied 2 h ago' },
    { k: 'FLT-439', y: 'bug', p: 'med', s: 'S', f: 'tom', t: 'Arrival alert fires twice at the same stop', l: ['notifications'], w: '<b>Tom R.</b> asked at 09:05' },
  ],
  readyqa: [
    { k: 'FLT-430', y: 'task', p: 'med', s: 'M', f: 'tom', t: 'Send the delivery photo with the proof of delivery', l: ['driver app'], w: '<b>Tom R.</b> merged it today' },
    { k: 'FLT-433', y: 'bug', p: 'high', s: 'S', f: 'jan', t: 'Map pins jump when the list is sorted by distance', l: ['dispatch'], w: '<b>Jan S.</b> merged it Fri' },
  ],
  inqa: [
    { k: 'FLT-427', y: 'task', p: 'med', s: 'M', f: 'anna', t: "Export the week's routes as a PDF", l: ['reports'], w: '<b>Anna K.</b> is testing it' },
    { k: 'FLT-425', y: 'story', p: 'low', s: 'S', f: 'jan', t: 'Dispatch can pin a note to a stop', l: ['dispatch'], w: '<b>Anna K.</b> is testing it' },
  ],
};
const done = [
  { k: 'FLT-421', y: 'bug', p: 'high', s: 'S', f: 'tom', t: 'Retry the upload when the van leaves a dead zone', w: '<b>Tom R.</b> today 09:40' },
  { k: 'FLT-418', y: 'story', p: 'med', s: 'S', f: 'anna', t: "Fuel stops show the card's last four digits", w: '<b>Anna K.</b> Fri' },
  { k: 'FLT-415', y: 'task', p: 'med', s: 'M', f: 'jan', t: 'Dispatch sees which drivers are on a call', w: '<b>Jan S.</b> Thu' },
  { k: 'FLT-409', y: 'bug', p: 'low', s: 'S', f: 'piotr', t: 'Login screen remembers the depot', w: '<b>Piotr</b> Wed' },
];

const col = st => `<section class="col lane" data-status="${st}" style="--st:var(--st-${st})" aria-label="${STATUS[st]}">
  <div class="ch">${use('s-' + st)}<span>${STATUS[st]}</span><span class="grow"></span><button class="add" type="button" aria-label="New issue in ${STATUS[st]}">${icon('plus', 'i i-s')}</button></div>
  <div class="why" role="note">${icon('lock')}<span></span></div>
  <div class="stack" data-zone="${STATUS[st]}">
${cols[st].map(card).join('\n')}
  </div>
</section>`;

export default {
  title: 'Board',
  nav: 'board',
  drag: true,
  css: `
.boardwrap{flex:1;min-height:0;display:flex;gap:12px;padding:14px 28px 14px}
.cols{flex:1;min-width:0;display:flex;gap:12px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;transition:mask-size .2s}
.cols::-webkit-scrollbar{display:none}
.cols.more{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 46px),transparent calc(100% - 14px));mask-image:linear-gradient(to right,#000 calc(100% - 46px),transparent calc(100% - 14px))}
.cols.less.more{-webkit-mask-image:linear-gradient(to right,transparent 14px,#000 46px,#000 calc(100% - 46px),transparent calc(100% - 14px));mask-image:linear-gradient(to right,transparent 14px,#000 46px,#000 calc(100% - 46px),transparent calc(100% - 14px))}
.cols.less:not(.more){-webkit-mask-image:linear-gradient(to right,transparent 14px,#000 46px);mask-image:linear-gradient(to right,transparent 14px,#000 46px)}
.col{flex:0 0 200px;min-width:0;display:flex;flex-direction:column;background:var(--lane);border-radius:14px;padding:4px 4px 0;min-height:0;position:relative;transition:background-color .16s cubic-bezier(.2,0,0,1),box-shadow .16s cubic-bezier(.2,0,0,1)}
.ch{display:flex;align-items:center;gap:8px;height:36px;padding:0 6px 0 10px;font-weight:650;font-size:13px;flex:none}
.ch .add{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--text3);opacity:0;transition:opacity .12s}
.col:hover .add,.ch .add:focus-visible{opacity:1}
.ch .add:hover{background:var(--hover);color:var(--text)}
body.dragging .ch .add{opacity:0}
.stack{position:relative;flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:2px 2px 16px;scrollbar-width:none}
.stack::-webkit-scrollbar{display:none}

/* card */
.card{display:block;position:relative;flex:none;background:var(--card);border-radius:11px;padding:10px 11px 9px;box-shadow:var(--sh-card);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:manipulation;transition:transform .18s cubic-bezier(.2,0,0,1),box-shadow .18s cubic-bezier(.2,0,0,1)}
.card:hover{transform:translateY(-1px);box-shadow:var(--sh-hover)}
.card:focus-visible{outline:2px solid var(--focus);outline-offset:2px;border-radius:11px}
.ct{display:flex;align-items:center;gap:6px;height:22px}
.ct .size{margin-right:2px}
.card h3{margin:5px 0 0;font-size:14px;line-height:19px;font-weight:550;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-wrap:pretty}
.card h3 a{-webkit-user-drag:none;cursor:inherit}
.card h3 a:hover{text-decoration:underline;text-decoration-color:var(--control);text-underline-offset:3px;cursor:pointer}
.labels{display:flex;gap:4px;align-items:center;margin-top:8px;flex-wrap:wrap}
.cf{display:flex;align-items:center;gap:8px;margin-top:9px;padding-top:8px;box-shadow:inset 0 1px 0 var(--hair);font-size:12px;line-height:16px;color:var(--text3)}
.cf .when{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cf .when b{font-weight:600;color:var(--text2)}
[hidden]{display:none !important}

/* arrival: one short sweep, left to right */
.card.sweep{animation:arrive .42s cubic-bezier(.2,0,0,1) both;animation-delay:var(--d,0ms)}
@keyframes arrive{from{opacity:0;transform:translateY(8px)}}

/* drag states */
body.dragging,body.dragging *{cursor:grabbing !important}
body.dragging.nope,body.dragging.nope *{cursor:not-allowed !important}
body.dragging .card:hover{transform:none;box-shadow:var(--sh-card)}
.card.ghost{background:repeating-linear-gradient(135deg,transparent 0 6px,var(--hover) 6px 7px);box-shadow:none;outline:1.5px dashed var(--control);outline-offset:-1.5px}
.card.ghost > *{visibility:hidden}
.card.ghost::after{content:attr(data-key) " was here\\A Esc puts it back";white-space:pre;position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:12.5px;line-height:18px;color:var(--text3)}
.card.preview{background:var(--signal-soft);box-shadow:inset 0 0 0 1.5px var(--signal-ring);cursor:default}
.card.preview > :not(.lands){opacity:.55}
.lands{position:absolute;top:-9px;right:10px;height:18px;padding:0 7px;border-radius:6px;background:var(--accent);color:var(--on-accent);font-size:11px;font-weight:650;line-height:18px;box-shadow:0 2px 6px -2px #0E142840}
.card.lifted{position:fixed;z-index:70;margin:0;pointer-events:none;overflow:hidden;transform:rotate(var(--tilt,0deg)) scale(var(--sc,1));transition:transform .16s cubic-bezier(.2,0,0,1),box-shadow .16s cubic-bezier(.2,0,0,1)}
.card.lifted.up{--sc:1.035;--tilt:-1.5deg;box-shadow:var(--sh-lift)}
.card.lifted.flying{transition:none}
.card.landed{animation:landed .7s cubic-bezier(.2,0,0,1)}
@keyframes landed{0%{box-shadow:0 0 0 2px var(--accent),var(--sh-card)}100%{box-shadow:0 0 0 2px transparent,var(--sh-card)}}

.lane.lit{background:color-mix(in srgb,var(--st) 10%,var(--lane));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--st) 75%,transparent),0 0 0 4px color-mix(in srgb,var(--st) 14%,transparent)}
.lane.lit .ch{color:var(--text)}
.why{display:none;margin:0 2px 8px;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:10px;background:var(--card);box-shadow:var(--sh-pop);font-size:12.5px;line-height:17px;color:var(--text2);flex:none}
.why b{display:block;color:var(--text);font-weight:650}
.why .i{margin-top:1px;color:var(--text3)}
.lane.refused{background:transparent;box-shadow:inset 0 0 0 1.5px var(--hair2)}
.lane.refused .why{display:flex;animation:fade .15s cubic-bezier(.2,0,0,1)}
.lane.refused .stack,.lane.refused .ch{opacity:.38;filter:saturate(.4);transition:opacity .15s}
.lane.refused.over .why{box-shadow:0 0 0 1.5px var(--text2),var(--sh-pop)}

/* Done: a real lane pinned at the end, compact rows, collapses to a rail */
.done{flex:0 0 224px;display:flex;flex-direction:column;background:var(--card);border-radius:14px;box-shadow:var(--sh-card);padding:4px 4px 0;min-height:0;position:relative;transition:flex-basis .24s cubic-bezier(.2,0,0,1),background-color .16s,box-shadow .16s}
.done .ch small{font-weight:500;color:var(--text3);font-size:12px}
.done .toggle{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;color:var(--text3)}
.done .toggle:hover{background:var(--hover);color:var(--text)}
.done .stack{gap:0;padding:0 2px 8px}
.done .card,.card.compact{background:transparent;box-shadow:none;border-radius:9px;padding:9px 8px 9px}
.done .card + .card::before{content:"";position:absolute;left:8px;right:8px;top:0;height:1px;background:var(--hair)}
.done .card:hover{background:var(--hover);transform:none;box-shadow:none}
.done .card .ty,.done .card .pr,.done .card .size,.done .card .labels,.card.compact .ty,.card.compact .pr,.card.compact .size,.card.compact .labels{display:none}
.done .card h3,.card.compact h3{margin-top:2px;font-size:13.5px;line-height:18px}
.done .card .cf,.card.compact .cf{margin-top:3px;padding-top:0;box-shadow:none}
.card.lifted.compact{background:var(--card)}
.done .card.preview{background:var(--signal-soft);box-shadow:inset 0 0 0 1.5px var(--signal-ring);margin:6px 0}
.done .card.preview::before{display:none}
.done .card.ghost{outline-offset:-1.5px}
.dnote{margin:0;padding:10px 10px 12px;color:var(--text3);font-size:12px;line-height:16px;box-shadow:inset 0 1px 0 var(--hair)}
.done .rail{display:none}
.done.shut{flex-basis:52px;padding:6px 0}
.done.shut > :not(.rail){display:none}
.done.shut .rail{display:flex;flex:1;flex-direction:column;align-items:center;gap:12px;padding-top:6px;border-radius:14px;width:100%;color:var(--text)}
.done.shut .rail:hover{background:var(--hover)}
.rail .v{writing-mode:vertical-rl;font-weight:650;font-size:13px}
.done.lit{background:color-mix(in srgb,var(--st-done) 10%,var(--card));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--st-done) 75%,transparent),0 0 0 4px color-mix(in srgb,var(--st-done) 14%,transparent)}
`,
  body: `<main class="sheet">
  <header class="phead">
    <div class="prow">
      <h1 class="display">Board</h1>
      <div class="ctx"><b>Route stability</b><span class="meter" role="img" aria-label="Day 6 of 10"><i class="p"></i><i class="p"></i><i class="p"></i><i class="p"></i><i class="p"></i><i class="now"></i><i></i><i></i><i></i><i></i></span><small>Ends Fri 27 Nov, 5 days left</small></div>
      <span class="grow"></span>
      <div class="seg" role="group" aria-label="Show"><button type="button" aria-pressed="true">Sprint</button><button type="button" aria-pressed="false">All open</button></div>
      <a class="btn primary" href="backlog-new-issue.html#new" data-new>${icon('plus')}New issue${kbd('C')}</a>
    </div>
    <div class="frow">
      <label class="search">${icon('search', 'i i-s')}<span class="ph">Filter by title or key</span>${kbd('/')}</label>
      <div class="faces" role="group" aria-label="Assignee">
        <button type="button" aria-pressed="false" title="Anna K.">${use('f-anna', 26)}</button>
        <button type="button" aria-pressed="false" title="Piotr">${use('f-piotr', 26)}</button>
        <button type="button" aria-pressed="false" title="Jan S.">${use('f-jan', 26)}</button>
        <button type="button" aria-pressed="false" title="Tom R.">${use('f-tom', 26)}</button>
      </div>
      <span class="sep"></span>
      <button class="chipf" type="button">Type${icon('down')}</button>
      <button class="chipf" type="button">Priority${icon('down')}</button>
      <button class="chipf" type="button">Label${icon('down')}</button>
      <span class="grow"></span>
      <span class="hint">${kbd('Alt', '←', '→')}<span>moves a selected card</span></span>
    </div>
  </header>
  <div class="boardwrap" id="board">
    <div class="cols" id="cols">
${['todo', 'progress', 'review', 'readyqa', 'inqa'].map(col).join('\n')}
    </div>
    <section class="done lane" data-compact data-status="done" style="--st:var(--st-done)" aria-label="Done this sprint">
      <div class="ch">${use('s-done')}<span>Done</span><small>this sprint</small><span class="grow"></span><button class="toggle" type="button" data-done-toggle aria-expanded="true" title="Collapse Done ]">${icon('right', 'i i-s')}</button></div>
      <div class="stack" data-zone="Done">
${done.map(card).join('\n')}
      </div>
      <p class="dnote">Drop a card here to finish it. Older work is on the Issues page.</p>
      <button class="rail" type="button" data-done-toggle aria-label="Open Done">${use('s-done', 16)}<span class="v">Done this sprint</span></button>
    </section>
  </div>
</main>`,
  js: `
const board = document.getElementById('board'), colsEl = document.getElementById('cols');
const glyphOf = z => { const st = z.closest('.lane').dataset.status; return '<svg width="14" height="14" aria-hidden="true"><use href="#s-' + st + '"/></svg>'; };
const drag = makeDrag({
  board, item: '.card', scroller: colsEl,
  // Fleet's workflow: Ready for QA only takes work that comes from Code review.
  accept: (from, to) => to.dataset.zone === 'Ready for QA' && from !== to && from.dataset.zone !== 'Code review'
    ? '<b>Only from Code review</b>Fleet\\'s workflow sends work through Code review first.' : null,
  order: () => [...board.querySelectorAll('[data-zone]')],
  glyph: glyphOf,
  verb: z => z.dataset.zone === 'Done' ? 'finished, moved to' : 'moved to',
  onMoved: (it, from, to, undo) => { const w = it.querySelector('.cf .when'); if (w && !undo) w.innerHTML = '<b>Anna K.</b> moved it just now'; },
  onScroll: edges,
});
function edges() { colsEl.classList.toggle('more', colsEl.scrollLeft + colsEl.clientWidth < colsEl.scrollWidth - 2); colsEl.classList.toggle('less', colsEl.scrollLeft > 2); }
colsEl.addEventListener('scroll', edges, { passive: true }); addEventListener('resize', edges); edges();

// Done collapses to a rail; ] toggles it.
const doneEl = board.querySelector('.done');
function toggleDone() { const shut = doneEl.classList.toggle('shut'); doneEl.querySelectorAll('[data-done-toggle]').forEach(b => b.setAttribute('aria-expanded', !shut)); requestAnimationFrame(edges); setTimeout(edges, 260); }
doneEl.addEventListener('click', e => { if (e.target.closest('[data-done-toggle]')) toggleDone(); });

document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || wilco.typing(e) || wilco.layers.length || document.documentElement.dataset.drag !== 'idle') return;
  if (e.key === ']') toggleDone();
  if (e.key === 'c' || e.key === 'C') location.href = 'backlog-new-issue.html#new';
});

// Arrival: one short sweep, column by column.
if (!wilco.rm()) board.querySelectorAll('.lane').forEach((lane, i) => lane.querySelectorAll('.card').forEach((c, j) => {
  c.style.setProperty('--d', (i * 55 + j * 35) + 'ms'); c.classList.add('sweep');
  c.addEventListener('animationend', () => { c.classList.remove('sweep'); c.style.removeProperty('--d'); }, { once: true });
}));
`,
};
