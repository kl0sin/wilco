import { use, icon, kbd, key, STATUS, PRI, PEOPLE } from './kit.mjs';
import { gridSwitch, gridJs } from './issue.mjs';

const rows = [
  ['FLT-441', 'progress', 'bug', 'Driver app loses the route after a call', ['driver app', 'navigation'], 'piotr', 'highest', 'M', 'Route stability', '10:41'],
  ['FLT-450', 'progress', 'bug', 'Sign-off screen accepts an empty signature', ['driver app'], 'tom', 'highest', 'S', 'Route stability', '09:58'],
  ['FLT-459', 'todo', 'bug', 'Service history skips the oil change done at the depot', ['fleet admin'], 'none', 'highest', 'S', '', 'Yesterday'],
  ['FLT-452', 'todo', 'bug', 'Fuel card report totals are off by one day', ['reports', 'billing'], 'jan', 'high', 'M', 'Route stability', '08:30'],
  ['FLT-447', 'progress', 'task', "Keep the day's stops on the phone for offline mode", ['offline', 'driver app'], 'piotr', 'high', 'L', 'Route stability', '10:02'],
  ['FLT-433', 'readyqa', 'bug', 'Map pins jump when the list is sorted by distance', ['dispatch'], 'jan', 'high', 'S', 'Route stability', 'Fri'],
  ['FLT-461', 'todo', 'story', "Drivers see tomorrow's first stop the night before", ['driver app'], 'anna', 'high', 'M', '', 'Thu'],
  ['FLT-463', 'todo', 'task', 'Move the vehicle import to a background job', ['fleet admin'], 'jan', 'high', 'S', '', 'Thu'],
  ['FLT-438', 'review', 'task', 'Import vehicles from a CSV file', ['fleet admin'], 'jan', 'med', 'M', 'Route stability', '11:20'],
  ['FLT-439', 'review', 'bug', 'Arrival alert fires twice at the same stop', ['notifications'], 'tom', 'med', 'S', 'Route stability', '09:05'],
  ['FLT-430', 'readyqa', 'task', 'Send the delivery photo with the proof of delivery', ['driver app'], 'tom', 'med', 'M', 'Route stability', '07:51'],
  ['FLT-427', 'inqa', 'task', "Export the week's routes as a PDF", ['reports'], 'anna', 'med', 'M', 'Route stability', 'Yesterday'],
  ['FLT-455', 'todo', 'story', "Show the depot's opening hours on the stop sheet", ['driver app'], 'tom', 'med', 'S', 'Depot handover', 'Thu'],
  ['FLT-464', 'todo', 'bug', 'Odometer photo upload fails on slow networks', ['driver app', 'offline'], 'tom', 'med', 'M', '', 'Wed'],
  ['FLT-436', 'review', 'task', 'Round arrival times to the nearest five minutes', ['eta'], 'anna', 'low', 'S', 'Route stability', '2 h ago'],
  ['FLT-458', 'todo', 'task', 'Let dispatch reassign a stop without calling the driver', ['dispatch'], 'none', 'low', 'L', 'Depot handover', 'Mon'],
  ['FLT-425', 'inqa', 'story', 'Dispatch can pin a note to a stop', ['dispatch'], 'jan', 'low', 'S', 'Route stability', 'Mon'],
];
const tr = (r, i) => `<a class="tr${i === 3 ? ' kb' : ''}" href="issue.html">
  <span class="c-st">${use('s-' + r[1])}<span>${STATUS[r[1]]}</span></span>
  <span class="c-key">${use('y-' + r[2])}${key(r[0])}</span>
  <span class="c-t"><span class="t">${r[3]}</span>${r[4].slice(0, 1).map(l => `<span class="label">${l}</span>`).join('')}</span>
  <span class="c-who">${use('f-' + r[5], 20)}<span>${PEOPLE[r[5]]}</span></span>
  <span class="c-pr">${use('p-' + r[6])}<span>${PRI[r[6]]}</span></span>
  <span class="c-sz"><span class="size">${r[7]}</span></span>
  <span class="c-sp">${r[8] || '<span class="none">Not in a sprint</span>'}</span>
  <span class="c-up">${r[9]}</span>
</a>`;

export default {
  title: 'Issues',
  nav: 'issues',
  css: `
.sheet{overflow:visible}
.shell{height:auto}
.list{position:relative;padding:12px 28px 72px}
.grid{display:none;position:absolute;inset:0 28px;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;pointer-events:none;z-index:0}
.gridon .grid{display:grid}
.grid i{background:color-mix(in srgb,var(--st-review) 5%,transparent);box-shadow:inset 1px 0 0 color-mix(in srgb,var(--st-review) 16%,transparent),inset -1px 0 0 color-mix(in srgb,var(--st-review) 16%,transparent)}
.measure{display:none;position:absolute;left:28px;right:28px;top:-2px;height:16px;align-items:center;gap:6px;font:600 11px/16px 'Instrument Sans',sans-serif;color:#2560D0;z-index:2}
[data-theme=dark] .measure{color:#8FB3FF}
.gridon .measure{display:flex}
.measure::before,.measure::after{content:"";flex:1;height:1px;background:currentColor;opacity:.6}
.table{position:relative;z-index:1;background:var(--card);border-radius:14px;box-shadow:var(--sh-card);margin-top:8px}
.th,.tr{display:grid;grid-template-columns:118px 84px minmax(0,1fr) 108px 92px 36px 124px 72px;column-gap:16px;align-items:center;padding:0 16px}
.th{height:36px;font-size:12px;color:var(--text3);font-weight:500;box-shadow:inset 0 -1px 0 var(--hair2);position:sticky;top:0;background:var(--card);border-radius:14px 14px 0 0;z-index:1}
.th .r,.c-up{text-align:right}
.th .sorted{color:var(--text);font-weight:650;display:inline-flex;gap:4px;align-items:center}
.th .sorted .i{width:12px;height:12px}
.tr{height:40px;position:relative;transition:background-color .12s}
.tr + .tr::before{content:"";position:absolute;left:16px;right:16px;top:0;height:1px;background:var(--hair)}
.tr:hover{background:var(--hover)}
.tr:hover::before,.tr:hover + .tr::before{opacity:0}
.tr:last-child{border-radius:0 0 14px 14px}
.tr.kb{background:var(--hover);box-shadow:inset 2px 0 0 var(--ink)}
.tr.kb::before,.tr.kb + .tr::before{opacity:0}
.tr > span{min-width:0;display:flex;align-items:center;gap:8px;white-space:nowrap}
.c-st{font-size:13px;color:var(--text2)}
.c-key .key{font-size:12px}
.c-t .t{overflow:hidden;text-overflow:ellipsis;font-weight:550;flex:0 1 auto}
.c-t .label{flex:none}
.c-who,.c-pr,.c-sp{font-size:13px;color:var(--text2)}
.c-who span,.c-sp{overflow:hidden;text-overflow:ellipsis}
.c-sp .none{color:var(--text3)}
.c-up{justify-content:flex-end;font-size:12.5px;color:var(--text3);font-variant-numeric:tabular-nums}
.foot-hint{display:flex;gap:16px;margin-top:14px;padding:0 4px;position:relative;z-index:1}
.gridbtn{position:fixed;right:24px;bottom:24px;z-index:60;height:40px;padding:0 6px 0 14px;border-radius:20px;background:var(--card);box-shadow:var(--sh-pop);display:flex;align-items:center;gap:10px;font-weight:600;color:var(--text2);cursor:pointer;user-select:none}
.gridbtn input{position:absolute;opacity:0}
.gridbtn .sw{width:34px;height:20px;border-radius:10px;background:var(--control);position:relative;transition:background-color .16s}
.gridbtn .sw::after{content:"";position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .18s cubic-bezier(.3,1.3,.6,1)}
.gridbtn input:checked + .sw{background:var(--ink)}
[data-theme=dark] .gridbtn input:checked + .sw::after{background:var(--sheet)}
.gridbtn input:checked + .sw::after{transform:translateX(14px)}
.gridbtn .kbd{margin-right:4px}
`,
  body: `<main class="sheet gridon" id="sheet">
  <header class="phead">
    <div class="prow">
      <h1 class="display">Issues</h1>
      <div class="ctx"><small>Everything in Fleet, highest priority first</small></div>
      <span class="grow"></span>
      <div class="seg" role="group" aria-label="Show"><button type="button" aria-pressed="true">Open</button><button type="button" aria-pressed="false">Done</button><button type="button" aria-pressed="false">All</button></div>
      <a class="btn primary" href="backlog-new-issue.html#new">${icon('plus')}New issue${kbd('C')}</a>
    </div>
    <div class="frow">
      <label class="search">${icon('search', 'i i-s')}<span class="ph">Filter by title or key</span>${kbd('/')}</label>
      <div class="faces" role="group" aria-label="Assignee">
        <button type="button" title="Anna K.">${use('f-anna', 26)}</button><button type="button" title="Piotr">${use('f-piotr', 26)}</button><button type="button" title="Jan S.">${use('f-jan', 26)}</button><button type="button" title="Tom R.">${use('f-tom', 26)}</button>
      </div>
      <span class="sep"></span>
      <button class="chipf" type="button">Status${icon('down')}</button>
      <button class="chipf" type="button">Type${icon('down')}</button>
      <button class="chipf" type="button">Priority${icon('down')}</button>
      <button class="chipf" type="button">Label${icon('down')}</button>
      <button class="chipf" type="button">Sprint${icon('down')}</button>
      <span class="grow"></span>
      <span class="hint">${kbd('J', 'K')}<span>move,</span>${kbd('↵')}<span>opens</span></span>
    </div>
  </header>
  <div class="list">
    <div class="grid" aria-hidden="true">${'<i></i>'.repeat(12)}</div>
    <div class="measure"><span>Workspace page, 12 fluid columns, 28 px sides, no max width</span></div>
    <div class="table" role="table" aria-label="Issues">
      <div class="th" role="row"><span>Status</span><span>Key</span><span>Title</span><span>Assignee</span><span class="sorted">Priority${icon('down')}</span><span>Size</span><span>Sprint</span><span class="r">Updated</span></div>
${rows.map(tr).join('\n')}
    </div>
    <div class="foot-hint"><span class="hint">Closed issues stay here; switch to Done or All to see them.</span></div>
  </div>
</main>
${gridSwitch}`,
  js: gridJs,
};
