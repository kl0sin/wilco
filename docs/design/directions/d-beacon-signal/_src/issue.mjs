import { use, icon, kbd } from './kit.mjs';

const prop = (name, v, k) => `<button class="prop" type="button"><span>${name}</span><span class="v">${v}</span>${k ? kbd(k) : '<span></span>'}</button>`;
const opt = (st, name, state, note = '') => `<div class="sopt${state === 'cur' ? ' cur' : ''}${state === 'no' ? ' no' : ''}" role="menuitemradio" aria-checked="${state === 'cur'}"${state === 'no' ? ' aria-disabled="true"' : ''}>${use('s-' + st)}<span class="grow">${name}${note ? `<small>${note}</small>` : ''}</span>${state === 'cur' ? icon('check', 'i i-s') : state === 'no' ? icon('lock', 'i i-s') : ''}</div>`;

export const readingCss = `
.sheet{overflow:visible}
.shell{height:auto}
.topbar{display:flex;align-items:center;gap:8px;height:52px;padding:0 20px 0 28px;box-shadow:inset 0 -1px 0 var(--hair);flex:none}
.crumbs{display:flex;align-items:center;gap:8px;color:var(--text3);font-weight:500}
.crumbs a:hover{color:var(--text)}
.crumbs .i{width:12px;height:12px;color:var(--text4)}
.pager{display:flex;align-items:center;gap:4px;color:var(--text3);font-size:12.5px;margin-right:8px}
/* reading page: 12 columns, 24 gutter, max 1128. Reading 8 columns (flexes up to 744), side panel 4 columns (360, fixed). */
.read{position:relative;display:grid;grid-template-columns:repeat(8,minmax(0,1fr)) 360px;column-gap:24px;max-width:1128px;width:100%;margin:0 auto;padding:28px 28px 72px;box-sizing:content-box}
.read > *{position:relative;z-index:1}
.read > .main{grid-column:1/9}
.read > .side-panel{grid-column:9}
.grid{display:none;position:absolute;inset:0 28px;grid-template-columns:repeat(8,minmax(0,1fr)) repeat(4,72px);column-gap:24px;pointer-events:none;z-index:0}
.gridon .grid{display:grid}
.grid i{background:color-mix(in srgb,var(--st-review) 5%,transparent);box-shadow:inset 1px 0 0 color-mix(in srgb,var(--st-review) 16%,transparent),inset -1px 0 0 color-mix(in srgb,var(--st-review) 16%,transparent)}
.read > .grid,.read > .measure{position:absolute}
.measure{display:none;top:8px;height:16px;align-items:center;gap:6px;font:600 11px/16px 'Instrument Sans',sans-serif;color:#2560D0;z-index:2}
[data-theme=dark] .measure{color:#8FB3FF}
.gridon .measure{display:flex}
.measure::before,.measure::after{content:"";flex:1;height:1px;background:currentColor;opacity:.6}
.measure span{padding:0 4px;white-space:nowrap}
.gridbtn{position:fixed;right:24px;bottom:24px;z-index:60;height:40px;padding:0 6px 0 14px;border-radius:20px;background:var(--card);box-shadow:var(--sh-pop);display:flex;align-items:center;gap:10px;font-weight:600;color:var(--text2);cursor:pointer;user-select:none}
.gridbtn input{position:absolute;opacity:0}
.gridbtn .sw{width:34px;height:20px;border-radius:10px;background:var(--control);position:relative;transition:background-color .16s}
.gridbtn .sw::after{content:"";position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .18s cubic-bezier(.3,1.3,.6,1)}
.gridbtn input:checked + .sw{background:var(--ink)}
[data-theme=dark] .gridbtn input:checked + .sw::after{background:var(--sheet)}
.gridbtn input:checked + .sw::after{transform:translateX(14px)}
.gridbtn input:focus-visible + .sw{outline:2px solid var(--focus);outline-offset:2px}
.gridbtn .kbd{margin-right:4px}
.panel{background:var(--card);border-radius:16px;box-shadow:var(--sh-card);padding:8px;align-self:start;position:sticky;top:20px}
.panel h2{margin:0;padding:10px 12px 8px;font-size:15px;line-height:20px;font-weight:650;display:flex;align-items:center}
.prop{display:grid;grid-template-columns:100px minmax(0,1fr) auto;align-items:center;gap:12px;min-height:40px;padding:4px 12px;border-radius:10px;width:100%;text-align:left;transition:background-color .12s}
.prop:hover{background:var(--hover)}
.prop > span:first-child{color:var(--text3);font-size:13px}
.prop .v{display:flex;align-items:center;gap:8px;min-width:0;font-weight:550;flex-wrap:wrap}
.prop .v small{font-weight:400;color:var(--text3);font-size:12.5px}
.prop > .kbd{opacity:0;transition:opacity .12s}
.prop:hover > .kbd,.prop:focus-visible > .kbd{opacity:1}
.dsep{height:1px;background:var(--hair);margin:6px 12px}
.foot{padding:10px 12px 8px;color:var(--text3);font-size:12.5px;line-height:18px}
`;

export const gridOverlay = (left, right) => `<div class="grid" aria-hidden="true">${'<i></i>'.repeat(12)}</div>
    <div class="measure" style="left:28px;width:calc(100% - 56px - 384px)"><span>${left}</span></div>
    <div class="measure" style="right:28px;width:360px"><span>${right}</span></div>`;
export const gridSwitch = `<label class="gridbtn"><input type="checkbox" id="gridsw" checked><span class="sw" aria-hidden="true"></span>Show the grid${kbd('G', 'G')}</label>`;
export const gridJs = `
const gsw = document.getElementById('gridsw'), sheetEl = document.getElementById('sheet');
gsw.addEventListener('change', () => sheetEl.classList.toggle('gridon', gsw.checked));
let lastG = 0;
document.addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || wilco.typing(e) || wilco.layers.length) return;
  if (e.key === 'g') { const n = Date.now(); if (n - lastG < 500) { gsw.checked = !gsw.checked; gsw.dispatchEvent(new Event('change')); lastG = 0; } else lastG = n; } });
`;

export default {
  title: 'FLT-441 Driver app loses the route after a call',
  nav: 'issues',
  css: readingCss + `
.keyline{display:flex;align-items:center;gap:10px}
.keyline .key{font-size:13px}
.keyline .t{color:var(--text3);font-size:12.5px}
.keyline .copy{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 8px;border-radius:7px;color:var(--text3);font-size:12.5px;font-weight:500;margin-left:4px}
.keyline .copy:hover{background:var(--hover);color:var(--text)}
.keyline .copy .i{width:14px;height:14px}
h1.title{margin:10px 0 0;font-size:44px;line-height:46px;text-wrap:balance}
.actions{display:flex;align-items:center;gap:8px;margin-top:18px;position:relative}
.status{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 8px 0 12px;border-radius:10px;background:var(--card);box-shadow:var(--sh-card);font-weight:650;transition:box-shadow .15s}
.status:hover,.status[aria-expanded=true]{box-shadow:var(--sh-hover)}
.status .i{width:14px;height:14px;color:var(--text3)}
.status .kbd{margin-left:2px}
.next{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 10px 0 12px;border-radius:10px;color:var(--text2);font-weight:550;box-shadow:inset 0 0 0 1px var(--control);transition:box-shadow .12s,color .12s}
.next:hover{color:var(--text);box-shadow:inset 0 0 0 1px var(--text2)}
.actions .note{color:var(--text3);font-size:12.5px;margin-left:6px}
.smenu{position:absolute;left:0;top:44px;z-index:20;width:300px;padding:6px;border-radius:12px;background:var(--card);box-shadow:var(--sh-pop);display:none;transform-origin:top left}
.smenu.on{display:block;animation:drop .18s cubic-bezier(.2,0,0,1)}
@keyframes drop{from{opacity:0;transform:translateY(-4px) scale(.98)}}
.smenu p{margin:0;padding:8px 10px 6px;font-size:12px;color:var(--text3)}
.sopt{display:flex;align-items:center;gap:10px;min-height:36px;padding:6px 10px;border-radius:8px;cursor:pointer}
.sopt:hover{background:var(--hover)}
.sopt small{display:block;font-size:12px;line-height:16px;color:var(--text3)}
.sopt.cur{font-weight:650}
.sopt.no{cursor:not-allowed;color:var(--text3)}
.sopt.no svg:first-child{opacity:.55}
.sopt.no:hover{background:none}
.sopt .i{color:var(--text3)}
.sec{margin-top:36px}
.sech{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:15px;line-height:20px;font-weight:650}
.sech .btn{height:28px;padding:0 8px 0 10px;font-size:13px}
.md{font-size:15px;line-height:25px;max-width:68ch}
.md p{margin:0 0 12px}
.md h3{font-size:14px;line-height:20px;margin:18px 0 6px;font-weight:650}
.md ol{margin:0 0 14px;padding-left:22px}
.md li{margin:2px 0;padding-left:4px}
.md li::marker{color:var(--text3);font-variant-numeric:tabular-nums}
.md code{font-family:'Martian Mono',monospace;font-stretch:87.5%;font-size:12.5px;padding:2px 6px;border-radius:6px;background:var(--lane);box-shadow:inset 0 0 0 1px var(--hair)}
.md pre{margin:4px 0 14px;padding:12px 16px;border-radius:10px;background:var(--lane);box-shadow:inset 0 0 0 1px var(--hair);font:12.5px/20px 'Martian Mono',monospace;font-stretch:87.5%;color:var(--text2);overflow:auto}
.md pre b{color:var(--text);font-weight:600}
.md a{text-decoration:underline;text-decoration-color:var(--control);text-underline-offset:3px}
.md blockquote{margin:0 0 12px;padding:2px 0 2px 14px;box-shadow:inset 2px 0 0 var(--hair2);color:var(--text2)}
.feed{list-style:none;margin:0;padding:0;position:relative}
.feed::before{content:"";position:absolute;left:13px;top:14px;bottom:24px;width:1px;background:var(--hair2)}
.ev{position:relative;display:grid;grid-template-columns:28px 1fr auto;gap:12px;align-items:start;padding:7px 0}
.ev .dot{width:28px;height:28px;display:grid;place-items:center;background:var(--sheet)}
.ev p{margin:4px 0 0;color:var(--text2);line-height:20px}
.ev p b{color:var(--text);font-weight:600}
.ev .st{display:inline-flex;align-items:center;gap:5px;font-weight:600;color:var(--text);vertical-align:-2px}
.ev time{color:var(--text3);font-size:12.5px;line-height:28px;white-space:nowrap;font-variant-numeric:tabular-nums}
.comment{grid-column:2/4;margin-top:-2px;padding:12px 14px;border-radius:12px;background:var(--card);box-shadow:var(--sh-card);font-size:14.5px;line-height:22px}
.branch{font-family:'Martian Mono',monospace;font-stretch:87.5%;font-size:12px;color:var(--text);padding:1px 6px;border-radius:6px;box-shadow:inset 0 0 0 1px var(--chip-ring)}
.compose{display:grid;grid-template-columns:28px 1fr;gap:12px;margin-top:12px}
.box{min-height:88px;border-radius:12px;background:var(--field);box-shadow:inset 0 0 0 1px var(--control);padding:12px 14px;color:var(--text3);display:flex;flex-direction:column;justify-content:space-between}
.box div{display:flex;align-items:center;gap:6px;justify-content:flex-end;font-size:12.5px}
`,
  body: `<main class="sheet gridon" id="sheet">
  <div class="topbar">
    <nav class="crumbs" aria-label="Breadcrumb">${use('t-flt', 20)}<a href="#">Fleet</a>${icon('right')}<a href="board.html">Board</a>${icon('right')}<span class="key">FLT-<b>441</b></span></nav>
    <span class="grow"></span>
    <span class="pager">${kbd('K')}${kbd('J')}&nbsp;previous and next on the board</span>
    <button class="iconbtn" type="button" aria-label="Copy link">${icon('link')}</button>
    <button class="iconbtn" type="button" aria-label="More">${icon('dots')}</button>
  </div>
  <div class="read">
    ${gridOverlay('Reading, 8 columns, flexes up to 744, prose 68 characters', 'Details, fixed 360')}
    <div class="main">
      <header>
        <div class="keyline">${use('y-bug')}<span class="key">FLT-<b>441</b></span><span class="t">Bug in Fleet</span><button class="copy" type="button">${icon('copy')}Copy line for your assistant</button></div>
        <h1 class="title display">Driver app loses the route after a call</h1>
        <div class="actions">
          <button class="status" type="button" id="statusbtn" aria-haspopup="menu" aria-expanded="false">${use('s-progress')}In progress${icon('down')}${kbd('S')}</button>
          <button class="next" type="button">${use('s-review')}Send to Code review${kbd('⇧', 'S')}</button>
          <span class="note">Fleet's next step from here</span>
          <div class="smenu" id="smenu" role="menu" aria-label="Status">
            <p>Move to, as Fleet's workflow allows</p>
            ${opt('todo', 'To do', '')}
            ${opt('progress', 'In progress', 'cur')}
            ${opt('review', 'Code review', '')}
            ${opt('readyqa', 'Ready for QA', 'no', 'Only from Code review')}
            ${opt('inqa', 'In QA', 'no', 'Only from Ready for QA')}
            ${opt('done', 'Done', '')}
          </div>
        </div>
      </header>
      <section class="sec">
        <h2 class="sech">Description<span class="grow"></span><button class="btn ghost" type="button">Edit${kbd('E')}</button></h2>
        <div class="md">
          <p>When a driver takes a phone call during navigation, the app comes back to the stop list and the active route is gone. The driver has to open the stop again and press <b>Start route</b>, which loses the turn they were on.</p>
          <h3>Steps to reproduce</h3>
          <ol>
            <li>Start the route for any stop with more than one leg.</li>
            <li>Call the phone, answer, and hang up after a few seconds.</li>
            <li>Return to the driver app: the stop list shows instead of the map.</li>
          </ol>
          <p>Seen on Android 14 and 15. The route survives a call on iOS. The log shows the screen being rebuilt, so we probably drop the state in <code>RouteScreen.onPause</code>:</p>
          <pre><b>W/RouteScreen</b>: state lost, routeId=null after resume (pid 18244)</pre>
          <blockquote>Dispatch needs this before the depot handover on Thursday.</blockquote>
        </div>
      </section>
      <section class="sec">
        <h2 class="sech">Activity</h2>
        <ol class="feed">
          <li class="ev"><span class="dot">${use('f-jan', 24)}</span><p><b>Jan S.</b> reported this</p><time>Mon 16 Nov, 08:12</time></li>
          <li class="ev"><span class="dot">${use('f-anna', 24)}</span><p><b>Anna K.</b> set the priority to <b>Highest</b></p><time>Mon 16 Nov, 09:40</time></li>
          <li class="ev"><span class="dot">${use('f-piotr', 24)}</span><p><b>Piotr</b> moved this from <span class="st">${use('s-todo')}To do</span> to <span class="st">${use('s-progress')}In progress</span></p><time>Tue 17 Nov, 10:02</time></li>
          <li class="ev"><span class="dot">${use('f-tom', 24)}</span><p><b>Tom R.</b> commented</p><time>Tue 17 Nov, 14:20</time>
            <div class="comment">Reproduced on the test phone with Android 15. If you rotate the phone after the call, the route comes back, so the state is there; we just do not read it on resume.</div></li>
          <li class="ev"><span class="dot">${use('f-piotr', 24)}</span><p><b>Piotr</b> linked the branch <span class="branch">flt-441-route-after-call</span></p><time>Today, 10:41</time></li>
        </ol>
        <div class="compose">${use('f-anna', 28)}<div class="box">Write a comment, Markdown works<div><span>Send with</span>${kbd('⌘', '↵')}</div></div></div>
      </section>
    </div>
    <aside class="panel side-panel" aria-label="Details">
      <h2>Details<span class="grow"></span><button class="iconbtn" type="button" aria-label="Collapse details">${icon('panel')}</button></h2>
      ${prop('Status', `${use('s-progress')}In progress`, 'S')}
      ${prop('Assignee', `${use('f-piotr', 22)}Piotr`, 'A')}
      ${prop('Reporter', `${use('f-jan', 22)}Jan S.`)}
      <div class="dsep"></div>
      ${prop('Type', `${use('y-bug')}Bug`, 'T')}
      ${prop('Priority', `${use('p-highest')}Highest`, 'P')}
      ${prop('Size', `<span class="size">M</span>Two to three days`, 'Z')}
      ${prop('Sprint', `Route stability<small>5 days left</small>`)}
      ${prop('Labels', `<span class="label">driver app</span><span class="label">navigation</span><span class="label">android</span>`, 'L')}
      <div class="dsep"></div>
      ${prop('Customer', `<span style="color:var(--customer)">Rivermouth Freight</span>`)}
      ${prop('Created', `Mon 16 Nov<small>by Jan S.</small>`)}
      <div class="foot">Every change is kept with who made it and when.</div>
    </aside>
  </div>
</main>
${gridSwitch}`,
  js: gridJs + `
const sb = document.getElementById('statusbtn'), sm = document.getElementById('smenu');
function closeS() { sm.classList.remove('on'); sb.setAttribute('aria-expanded', 'false'); const i = wilco.layers.findIndex(l => l.el === sm); if (i > -1) wilco.layers.splice(i, 1); }
function openS() { sm.classList.add('on'); sb.setAttribute('aria-expanded', 'true'); wilco.layers.push({ el: sm, close: closeS }); }
sb.addEventListener('click', () => sm.classList.contains('on') ? closeS() : openS());
document.addEventListener('mousedown', e => { if (sm.classList.contains('on') && !sm.contains(e.target) && !sb.contains(e.target)) closeS(); });
document.addEventListener('keydown', e => { if (e.key === 's' && !e.metaKey && !e.ctrlKey && !e.altKey && !wilco.typing(e) && !wilco.layers.length) openS(); });
`,
};
