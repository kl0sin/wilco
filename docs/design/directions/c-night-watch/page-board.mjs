import { ic, face, glyph, type, prio, key, meter, page, sidebar } from './lib.mjs';

const C = {
  452: { t: 'bug', title: 'Fuel card report totals are off by one day', p: 'high', sz: 'M', lb: ['reports'], who: 'anna', last: '<b>Anna K.</b> raised the priority, 2 hours ago' },
  459: { t: 'task', title: 'Let dispatchers reorder stops by dragging', p: 'low', sz: 'M', lb: ['web'], who: 'piotr', last: '<b>Piotr</b> created it, Mon' },
  455: { t: 'task', title: 'Add a depot filter to the trip history', p: 'medium', sz: 'S', lb: ['web'], who: 'jan', last: '<b>Jan S.</b> added it to the sprint, Mon' },
  458: { t: 'bug', title: 'Driver can’t attach a photo of a damaged pallet', p: 'medium', sz: 'M', lb: ['android'], who: 'tom', last: '<b>Tom R.</b> created it, yesterday' },
  449: { t: 'bug', title: 'Driver app loses the route after a call', p: 'urgent', sz: 'L', lb: ['android', 'navigation'], who: 'piotr', last: '<b>Piotr</b> moved it to In progress, 3 hours ago' },
  446: { t: 'task', title: 'Show the delivery window on the stop card', p: 'medium', sz: 'S', lb: ['driver app'], who: 'anna', last: '<b>Anna K.</b> pushed a branch, 40 min ago' },
  451: { t: 'task', title: 'Sync odometer readings when the van is offline', p: 'low', sz: 'L', lb: ['sync'], who: 'jan', last: '<b>Jan S.</b> commented, 1 hour ago' },
  440: { t: 'task', title: 'Dispatcher map clusters stops too early', p: 'medium', sz: 'M', lb: ['web'], who: 'tom', last: '<b>Tom R.</b> asked for review, 20 min ago' },
  443: { t: 'task', title: 'Export proof of delivery as a PDF', p: 'low', sz: 'S', lb: ['reports'], who: 'anna', last: '<b>Piotr</b> approved the changes, Tue' },
  437: { t: 'bug', title: 'Route ETA ignores the driver’s lunch break', p: 'high', sz: 'M', lb: ['navigation'], who: 'jan', last: '<b>Jan S.</b> moved it here, yesterday' },
  438: { t: 'task', title: 'Notification sound on Android 14 tablets', p: 'medium', sz: 'S', lb: ['android'], who: 'tom', last: '<b>Tom R.</b> moved it here, Tue' },
  432: { t: 'task', title: 'Trip history loads the last 30 days first', p: 'medium', sz: 'M', lb: ['web'], who: 'piotr', last: '<b>Anna K.</b> started testing, 1 hour ago' },
};
let n = 0;
const card = (k, cls = '', extra = '') => {
  const c = C[k];
  return `<article class="card ${cls}" tabindex="0" style="--c:${n++}"${cls.includes('ghost') ? ' aria-hidden="true"' : ''}>
<div class="c-top">${type(c.t)}${key('FLT', k)}<span class="grow"></span>${prio(c.p)}</div>
<h3 class="c-title">${c.title}</h3>
<div class="c-meta">${c.lb.map(l => `<span class="chip">${l}</span>`).join('')}<span class="chip size" title="Size">${c.sz}</span><span class="grow"></span>${face(c.who, 22)}</div>
<p class="c-last">${c.last}</p>${extra}</article>`;
};
const col = (i, st, label, inner, cls = '', note = '') => `<section class="col ${cls}" style="--col:${i};--st:var(--st-${st})" aria-label="${label}">
<header class="colh lit">${glyph(st)}<h2>${label}</h2><span class="grow"></span>${cls.includes('refused') ? ic('lock', 15) : `<button class="ib sm" type="button" aria-label="Add an issue to ${label}">${ic('plus', 16)}</button>`}</header>
${note}<div class="stack">${inner}</div></section>`;

const done = [
  ['done', 428, 'Stop list sorts by postcode, not by route', 'jan'],
  ['done', 430, 'Shared tablets remember the last driver', 'tom'],
  ['done', 433, 'Depot address autocomplete skips house numbers', 'anna'],
  ['done', 435, 'Signature pad is too small on phones', 'piotr'],
  ['closed', 426, 'Route lost after a phone call', 'piotr', 'Duplicate'],
];

const css = `
.main{position:relative;height:100vh;overflow:hidden}
.board{position:relative;flex:1;min-height:0;margin:20px -28px 0;padding:0 28px 170px;overflow:auto;scrollbar-width:none;
  -webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 90px),transparent calc(100% - 6px));mask-image:linear-gradient(90deg,#000 calc(100% - 90px),transparent calc(100% - 6px))}
.cols{position:relative;display:flex;gap:12px;align-items:flex-start;width:max-content}
.col{position:relative;flex:0 0 264px;padding:2px 8px 8px;border-radius:14px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line);transition:background-color .16s,box-shadow .16s,opacity .2s}
.col::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(100% 70px at 50% 0,color-mix(in srgb,var(--st) var(--lamp),transparent),transparent)}
.colh{position:relative;display:flex;align-items:center;gap:8px;height:40px;padding:0 4px 0 6px}
.colh h2{margin:0;font-size:14px;font-weight:650}
.colh>.i{color:var(--text3);margin-right:6px}
.ib.sm{width:26px;height:26px;color:var(--text3)}
.stack{position:relative;display:flex;flex-direction:column;gap:8px}

.card{position:relative;padding:10px 12px 10px;border-radius:10px;background:var(--card);box-shadow:var(--sh-card);cursor:grab;
  transition:transform .16s cubic-bezier(.2,.8,.2,1),box-shadow .16s cubic-bezier(.2,.8,.2,1);
  animation:wake .5s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(.25s + var(--col,0) * .28s)}
.card::after{content:'';position:absolute;left:14px;right:14px;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--st),transparent);opacity:0;transition:opacity .16s}
.card:hover{transform:translateY(-2px);box-shadow:var(--sh-hover)}
.card:hover::after,.card:focus-visible::after{opacity:1}
@keyframes wake{from{opacity:0;transform:translateY(4px)}}
.c-top{display:flex;align-items:center;gap:7px;height:18px}
.c-title{margin:7px 0 0;font-size:14px;line-height:19px;font-weight:550;letter-spacing:-.003em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-wrap:pretty}
.c-meta{display:flex;align-items:center;gap:5px;margin-top:10px}
.c-last{margin:10px 0 0;padding-top:8px;border-top:1px solid var(--line);font-size:12px;line-height:16px;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c-last b{font-weight:600;color:var(--text2)}

/* drag states */
.lift,.card.ghost,.card.preview,.col.refused .card{pointer-events:none}
.card.ghost{background:transparent;box-shadow:none;outline:1.5px dashed var(--line3);outline-offset:-1.5px;cursor:default;animation:none}
.card.ghost>*{visibility:hidden}.card.ghost>.gh-label{visibility:visible}
.card.ghost .gh-label{position:absolute;inset:0;display:grid;place-items:center;opacity:1;font-size:12px;color:var(--text3)}
.card.preview{box-shadow:0 0 0 1.5px var(--signal),0 0 0 5px rgba(255,106,43,.13),0 0 26px -6px var(--signal-glow);animation:none}
.card.preview>*:not(.lands){opacity:.8}
.lands{position:absolute;top:-9px;right:10px;height:18px;padding:0 7px;border-radius:5px;background:var(--signal);color:var(--on-signal);font-size:11px;font-weight:700;line-height:18px}
.col.valid{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--st) 40%,transparent)}
.col.target{background:color-mix(in srgb,var(--st) 9%,var(--well));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--st) 75%,transparent),0 0 40px -10px color-mix(in srgb,var(--st) calc(var(--glow) * 70%),transparent)}
.col.target::before{background:radial-gradient(100% 120px at 50% 0,color-mix(in srgb,var(--st) 26%,transparent),transparent)}
.col.refused{background:repeating-linear-gradient(135deg,transparent 0 9px,var(--line) 9px 10px),var(--well)}
.col.refused .stack{opacity:.36;filter:saturate(.35)}.col.refused .colh .glyph{opacity:.5}.col.refused .colh h2{color:var(--text2)}
.why{position:relative;display:flex;gap:8px;align-items:flex-start;margin:0 0 8px;padding:9px 10px;border-radius:9px;background:var(--card);box-shadow:var(--sh-card);font-size:12.5px;line-height:17px;color:var(--text)}
.why .i{color:var(--text2);margin-top:1px}
.lift{position:absolute;z-index:8;width:256px;left:326px;top:292px;transform:rotate(2.6deg) scale(1.04);transform-origin:40% 20%;box-shadow:var(--sh-lift);background:var(--card-hi);cursor:grabbing;animation:none;--st:var(--st-rev)}
.lift .move{position:absolute;left:10px;bottom:-34px;display:flex;align-items:center;gap:6px;height:26px;padding:0 10px 0 8px;border-radius:8px;background:var(--pop);backdrop-filter:blur(10px);box-shadow:var(--sh-pop);font-size:12px;font-weight:600;white-space:nowrap}
.pointer{position:absolute;z-index:9;left:566px;top:330px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}

/* the load sweep: the beacon passes over the board once */
.sweep{position:absolute;z-index:7;top:-20px;bottom:-20px;left:0;width:300px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--beam) 55%,var(--beam2) 82%,transparent);transform:translateX(-340px) skewX(-8deg);animation:sweep 1.7s cubic-bezier(.4,0,.2,1) .15s forwards}
@keyframes sweep{70%{opacity:1}to{transform:translateX(1500px) skewX(-8deg);opacity:0}}

/* done tray */
.tray{position:absolute;left:0;right:0;bottom:0;z-index:9;padding:14px 84px 18px 28px;background:color-mix(in srgb,var(--console) 84%,transparent);backdrop-filter:blur(16px) saturate(1.3);box-shadow:inset 0 1px 0 var(--line),0 -18px 40px -20px rgba(0,0,0,calc(var(--glow) * .6))}
.tray-h{display:flex;align-items:center;gap:10px;height:28px}
.tray-h h2{margin:0;font-size:14px;font-weight:650}
.tray-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) 1.15fr;gap:10px;margin-top:10px}
.dt{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:10px;background:var(--card);box-shadow:var(--sh-card);min-width:0}
.dt-top{display:flex;align-items:center;gap:7px}
.dt p{margin:0;font-size:13px;line-height:18px;color:var(--text2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dt.closed{box-shadow:inset 0 0 0 1px var(--line2);background:transparent}
.sep-v{width:1px;align-self:stretch;background:var(--line);margin:0 6px}
`;

export default function html() {
  n = 0;
  const todo = [452, 455, 458, 459].map(k => card(k)).join('');
  const prog = card(449, 'ghost', '<span class="gh-label">Picked up from here</span>') + [446, 451].map(k => card(k)).join('');
  const rev = card(440) + card(449, 'preview', '<span class="lands">Lands here</span>') + card(443);
  const rqa = [437, 438].map(k => card(k)).join('');
  const qa = card(432);
  const lifted = card(449, 'lift', `<span class="move">${glyph('rev', 14)}Move to Code review</span>`);

  const board = `<div class="board" aria-label="Board">
<div class="cols">
${col(0, 'todo', 'To do', todo, 'valid')}
${col(1, 'prog', 'In progress', prog)}
${col(2, 'rev', 'Code review', rev, 'target')}
${col(3, 'rqa', 'Ready for QA', rqa, 'refused', `<p class="why">${ic('lock', 15)}<span>Moves here only from Code review. Finish the review first.</span></p>`)}
${col(4, 'qa', 'In QA', qa)}
${lifted}
<svg class="pointer" width="20" height="22" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.5 17 12l-6.6 1.2L14 20l-3 1.4-3.6-6.8L2.3 19Z" fill="#fff" stroke="#0B1020" stroke-width="1.4" stroke-linejoin="round"/></svg>
</div>
<div class="sweep" aria-hidden="true"></div>
</div>`;

  const tray = `<section class="tray" aria-label="Done in this sprint">
<div class="tray-h lit">${glyph('done')}<h2>Done in this sprint</h2><span class="t3">Drop a card here to finish it. Closed issues stay listed until the sprint ends.</span><span class="grow"></span><button class="btn quiet" type="button" style="height:28px;padding:0 8px">Hide${ic('hide', 16)}</button></div>
<div class="tray-row">${done.map(([s, k, t, w, r]) => `<article class="dt ${s}"><div class="dt-top">${glyph(s, 14)}${key('FLT', k)}${r ? `<span class="chip">${r}</span>` : ''}<span class="grow"></span>${face(w, 20)}</div><p>${t}</p></article>`).join('')}</div>
</section>`;

  const body = `<div class="shell">${sidebar('board')}
<main class="main">
<div class="ph"><h1 class="title">Board</h1>
<span class="ctx"><b>Sprint 14</b>${meter(7, 10)}<span>3 days left</span></span>
<span class="grow"></span>
<div class="seg" role="group" aria-label="Show"><button type="button" aria-pressed="true">Sprint</button><button type="button" aria-pressed="false">All open</button></div>
<button class="btn primary" type="button">${ic('plus', 16)}New issue<kbd>C</kbd></button></div>
<div class="filters">
<label class="search">${ic('search', 16)}<span>Filter by title or key</span><kbd>/</kbd></label>
<button class="fb" type="button">Type${ic('down', 16)}</button>
<button class="fb on" type="button">Assignee<span class="stack-faces">${face('anna', 18)}${face('piotr', 18)}</span>${ic('down', 16)}</button>
<button class="fb" type="button">Priority${ic('down', 16)}</button>
<button class="fb" type="button">Label${ic('down', 16)}</button>
</div>
${board}
${tray}
</main></div>`;
  return page('Board, Night watch', css, body);
}
