import { readFileSync } from 'node:fs';
import { use, icon, kbd } from './kit.mjs';

const side = readFileSync(new URL('./side.html', import.meta.url), 'utf8').replace('data-nav="board"', 'data-nav="board" aria-current="page"');
const cmdk = readFileSync(new URL('./cmdk.html', import.meta.url), 'utf8').match(/<div class="cmdk" [\s\S]*?<div class="cmdk-foot">[\s\S]*?<\/div>\s*<\/div>/)[0]
  .replace('class="cmdk"', 'class="cmdk still"');

const proj = (t, name, k, extra = '') => `<div class="mi${extra}" role="menuitemradio">${use('t-' + t, 28)}<span class="grow"><b>${name}</b><small>${k}</small></span>${extra.includes('cur') ? icon('check', 'i i-s') : extra.includes('hi') ? kbd('↵') : ''}</div>`;
const railIcon = (id, cur, tip) => `<span class="ri${cur ? ' cur' : ''}">${icon(id)}${tip ? `<span class="tip">${tip}</span>` : ''}</span>`;

export default {
  title: 'Shell overlays',
  nav: 'board',
  shell: false,
  css: `
body{background:var(--rail)}
.canvas{padding:32px 32px 48px;display:grid;grid-template-columns:330px 330px 236px 390px;gap:28px 24px;align-items:start;max-width:1440px}
.cap{margin:0 0 12px}
.cap b{display:block;font-weight:650;font-size:14px}
.cap p{margin:2px 0 0;color:var(--text3);font-size:12.5px;line-height:18px}
.frame{position:relative;height:600px;border-radius:16px;background:var(--rail);box-shadow:0 0 0 1px var(--hair2);overflow:hidden;display:grid;grid-template-columns:248px 1fr}
.frame .side{position:static;height:100%}
.frame .sheet{margin:8px 8px 8px 0;padding:18px 16px}
.ghostline{height:10px;border-radius:5px;background:var(--lane);margin-bottom:10px}
.pop{position:absolute;z-index:5;background:var(--card);border-radius:14px;box-shadow:var(--sh-pop);padding:6px}
.pop .find{display:flex;align-items:center;gap:8px;height:36px;padding:0 8px 0 10px;border-radius:9px;box-shadow:inset 0 0 0 1.5px var(--focus);color:var(--text3);margin-bottom:4px}
.pop .find .grow{color:var(--text3)}
.pop .find .caret{width:1.5px;height:18px;background:var(--text);margin-right:-6px;animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.pop h5{margin:0;padding:8px 10px 4px;font-size:12px;font-weight:500;color:var(--text3)}
.mi{display:flex;align-items:center;gap:10px;min-height:40px;padding:4px 10px 4px 8px;border-radius:9px;cursor:pointer}
.mi b{display:block;font-weight:600;line-height:18px}
.mi small{display:block;font-family:'Martian Mono',monospace;font-stretch:87.5%;font-size:11px;line-height:14px;color:var(--text3)}
.mi.hi{background:var(--hover)}
.mi.cur b{font-weight:650}
.mi .i{color:var(--text)}
.mi.plain{min-height:36px;gap:10px;color:var(--text2);font-weight:500}
.mi.plain .i{color:var(--text3)}
.mi.plain .kbd{margin-left:auto}
.div{height:1px;background:var(--hair);margin:6px 4px}
.switcher{left:12px;top:106px;width:300px;transform-origin:top left}
.frame.a .switch{background:var(--card);box-shadow:var(--sh-card)}
.acctm{left:12px;bottom:64px;width:300px;padding:6px}
.frame.b .acct{background:var(--hover)}
.who{display:flex;align-items:center;gap:12px;padding:10px 10px 12px}
.who b{display:block;font-weight:650}
.who small{display:block;color:var(--text3);font-size:12.5px}
.trow{padding:10px 10px 12px}
.trow .lbl{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px}
.trow .lbl b{font-weight:600}
.trow .lbl small{color:var(--text3);font-size:12px}
.trow .seg{display:grid;grid-template-columns:repeat(3,1fr);width:100%}
.trow .seg button{display:inline-flex;align-items:center;justify-content:center;gap:6px}
.trow .seg .i{width:14px;height:14px}
/* collapsed */
.frame.d{grid-template-columns:64px 1fr}
.rail{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 0 14px}
.rail .sep{width:28px;height:1px;background:var(--hair2);margin:6px 0}
.ri{position:relative;width:40px;height:34px;border-radius:9px;display:grid;place-items:center;color:var(--text3)}
.ri.cur{background:var(--card);box-shadow:var(--sh-card);color:var(--text)}
.ri.cur::before{content:"";position:absolute;left:-12px;top:9px;bottom:9px;width:3px;border-radius:0 3px 3px 0;background:var(--accent)}
.ri.hov{background:var(--hover);color:var(--text)}
.tip{position:absolute;left:48px;top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:6px;height:30px;padding:0 6px 0 10px;border-radius:8px;background:var(--ink);color:var(--on-ink);font-weight:600;font-size:13px;white-space:nowrap;z-index:3}
.tip .kbd{background:transparent;color:inherit;box-shadow:inset 0 0 0 1px currentColor;opacity:.75}
.rail .grow{flex:1}
/* phone */
.phone{position:relative;width:390px;height:600px;border-radius:28px;background:var(--sheet);box-shadow:0 0 0 1px var(--hair2),0 0 0 8px var(--rail),0 0 0 9px var(--hair2);overflow:hidden}
.topline{display:flex;align-items:center;gap:8px;height:52px;padding:0 8px 0 6px;box-shadow:inset 0 -1px 0 var(--hair)}
.topline h2{margin:0;font-size:28px;line-height:30px}
.topline .btn{height:34px;padding:0 10px}
.pbody{padding:12px 16px}
.pcard{height:88px;border-radius:11px;background:var(--card);box-shadow:var(--sh-card);margin-bottom:8px;padding:10px 12px}
.pcard .key{display:block;margin-bottom:6px}
.pcard b{font-weight:550;font-size:14px}
.pscrim{position:absolute;inset:0;background:var(--scrim)}
.slide{position:absolute;left:0;top:0;bottom:0;width:316px;background:var(--rail);box-shadow:16px 0 40px -12px #0E142866}
.slide .side{position:static;height:100%;padding-top:14px}
.slide .brand .themebtn{display:none}
.slide .closeb{position:absolute;right:10px;top:16px}
/* command menu frame */
.cwrap{grid-column:1/-1}
.cframe{position:relative;height:640px;border-radius:16px;background:var(--rail);box-shadow:0 0 0 1px var(--hair2);overflow:hidden}
.cframe .under{position:absolute;inset:8px 8px 8px 256px;border-radius:16px;background:var(--sheet);padding:20px 28px}
.cframe .under h1{margin:0;font-size:38px;line-height:40px}
.cframe .underside{position:absolute;left:12px;top:12px;width:224px}
.cframe .scrimx{position:absolute;inset:0;background:var(--scrim)}
.cmdk.still{position:absolute;left:calc(50% + 124px);top:72px;animation:none}
.cframe .note{position:absolute;left:24px;bottom:20px;width:200px;color:var(--on-ink);font-size:12.5px;line-height:18px}
.themefloat{position:fixed;right:24px;top:20px;z-index:20;width:40px;height:40px;border-radius:50%;background:var(--card);box-shadow:var(--sh-pop)}
`,
  body: `<main class="canvas">
  <section>
    <div class="cap"><b>Project switcher</b><p>Opens under the project button. Type to filter, arrows move, Enter opens.</p></div>
    <div class="frame a">${side}
      <div class="sheet"><div class="ghostline" style="width:60%"></div><div class="ghostline"></div></div>
      <div class="pop switcher" role="menu" aria-label="Switch project">
        <div class="find">${icon('search', 'i i-s')}<span class="caret"></span><span class="grow">Find a project</span>${kbd('P')}</div>
        <h5>Recent</h5>
        ${proj('flt', 'Fleet', 'FLT', ' cur')}
        ${proj('hrb', 'Harbour', 'HRB', ' hi')}
        ${proj('dpt', 'Depot', 'DPT')}
        ${proj('yrd', 'Yard', 'YRD')}
        <div class="div"></div>
        <div class="mi plain">${icon('projects')}All projects${kbd('G P')}</div>
      </div>
    </div>
  </section>
  <section>
    <div class="cap"><b>Account menu</b><p>Opens upward from the account row, so it never covers the page.</p></div>
    <div class="frame b">${side}
      <div class="sheet"><div class="ghostline" style="width:60%"></div><div class="ghostline"></div></div>
      <div class="pop acctm" role="menu" aria-label="Account">
        <div class="who">${use('f-anna', 36)}<div><b>Anna K.</b><small>anna.k@fleet-team.example</small></div></div>
        <div class="div"></div>
        <div class="trow"><div class="lbl"><b id="thl">Theme</b><small>Auto follows your system</small></div>
          <div class="seg" role="radiogroup" aria-labelledby="thl"><button type="button" aria-pressed="false" data-set="light">${icon('sun')}Light</button><button type="button" aria-pressed="false" data-set="dark">${icon('moon')}Dark</button><button type="button" aria-pressed="true" data-set="auto">${icon('auto')}Auto</button></div></div>
        <div class="div"></div>
        <div class="mi plain">${icon('beacon')}Connect your assistant</div>
        <div class="mi plain">${icon('out')}Sign out</div>
      </div>
    </div>
  </section>
  <section>
    <div class="cap"><b>Sidebar collapsed</b><p>Icons only, with names and keys on hover. ${kbd('[')} toggles it.</p></div>
    <div class="frame d">
      <nav class="rail" aria-label="Sidebar, collapsed">
        <span class="logo" style="margin:6px 0 8px"><svg width="24" height="24"><use href="#logo"/></svg></span>
        ${use('t-flt', 32)}
        <span style="height:6px"></span>
        ${railIcon('search', false)}
        <span class="sep"></span>
        ${railIcon('issues')}<span class="ri hov">${icon('backlog')}<span class="tip">Backlog${kbd('G B')}</span></span>${railIcon('board', true)}
        ${railIcon('members')}${railIcon('settings')}
        <span class="sep"></span>
        ${railIcon('projects')}${railIcon('people')}${railIcon('fields')}${railIcon('beacon')}
        <span class="grow"></span>
        ${railIcon('collapse')}
        ${use('f-anna', 28)}
      </nav>
      <div class="sheet" style="margin-left:0"><div class="ghostline" style="width:50%"></div><div class="ghostline"></div><div class="ghostline" style="width:80%"></div></div>
    </div>
  </section>
  <section>
    <div class="cap"><b>At 390 px wide</b><p>One top line with the menu button; the same sidebar slides over the page.</p></div>
    <div class="phone">
      <div class="topline"><button class="iconbtn" type="button" aria-label="Menu">${icon('menu')}</button>${use('t-flt', 24)}<h2 class="display">Board</h2><span class="grow"></span><button class="iconbtn" type="button" aria-label="Search">${icon('search')}</button><button class="btn primary" type="button" aria-label="New issue">${icon('plus')}</button></div>
      <div class="pbody">
        <div class="pcard"><span class="key">FLT-<b>452</b></span><b>Fuel card report totals are off by one day</b></div>
        <div class="pcard"><span class="key">FLT-<b>455</b></span><b>Show the depot's opening hours on the stop sheet</b></div>
        <div class="pcard"><span class="key">FLT-<b>458</b></span><b>Let dispatch reassign a stop without calling the driver</b></div>
        <div class="pcard"></div>
      </div>
      <div class="pscrim"></div>
      <div class="slide">${side.replace('class="side"', 'class="side" style="width:316px"')}<button class="iconbtn closeb" type="button" aria-label="Close menu">${icon('x')}</button></div>
    </div>
  </section>
  <section class="cwrap">
  <div class="cap"><b>Command menu</b><p>${'⌘K or Ctrl+K anywhere, or the search field in the sidebar. Arrows move, Enter opens, Esc closes it and focus goes back where it was.'}</p></div>
  <div class="cframe">
    <div class="underside">${'<div class="ghostline" style="background:var(--hair)"></div>'.repeat(3)}</div>
    <div class="under"><h1 class="display">Board</h1></div>
    <div class="scrimx"></div>
    ${cmdk}
  </div>
  </section>
</main>
<button class="iconbtn themebtn themefloat" type="button" data-theme-toggle aria-label="Switch to the dark theme">${icon('moon', 'i moon')}${icon('sun', 'i sun')}</button>`,
  js: `
document.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-set]').forEach(x => x.setAttribute('aria-pressed', x === b));
  const want = b.dataset.set === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : b.dataset.set;
  if (want !== document.documentElement.dataset.theme) wilco.toggleTheme(b);
}));
`,
};
