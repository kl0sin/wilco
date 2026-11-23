import { ic, face, glyph, type, key, page, sidebar, tile, logo } from './lib.mjs';

const css = `
body{background:var(--bg)}
.themer{top:18px;bottom:auto}
.canvas{padding:36px 32px 40px;min-height:100vh;background-image:radial-gradient(var(--line) 1px,transparent 1px);background-size:22px 22px}
.canvas>h1{margin:0;font:800 40px/40px 'Big Shoulders Stencil','Big Shoulders',sans-serif;letter-spacing:.012em}
.canvas>p{margin:8px 0 0;color:var(--text2);max-width:70ch}
.frames{display:flex;gap:24px;margin-top:28px;align-items:flex-start}
.fr h2{margin:0 0 4px;font-size:14px;font-weight:650}
.fr>p{margin:0 0 12px;font-size:13px;color:var(--text3);max-width:44ch}
.scr{position:relative;border-radius:16px;overflow:hidden;background:var(--bg);box-shadow:var(--sh-pop)}
.scr .side{position:absolute;left:0;top:0;bottom:0;height:auto;width:240px}
.scr .slice{position:absolute;left:240px;top:0;right:0;bottom:0;padding:22px 0 0 24px;background:radial-gradient(500px 300px at 0 0,rgba(255,106,43,calc(var(--glow)*.04)),transparent)}
.slice .title{font-size:34px}
.ghostcard{height:110px;margin-top:14px;border-radius:10px;background:var(--card);box-shadow:var(--sh-card);opacity:.7}
.pop{position:absolute;z-index:10;border-radius:14px;background:var(--pop);backdrop-filter:blur(18px) saturate(1.4);box-shadow:var(--sh-pop);padding:6px;animation:pop .16s cubic-bezier(.2,.8,.2,1)}
[data-theme=light] .pop{background:rgba(255,255,255,.94)}
@keyframes pop{from{opacity:0;transform:scale(.96)}}
.pop .find{display:flex;align-items:center;gap:8px;height:38px;padding:0 10px;margin-bottom:4px;border-radius:9px;background:var(--well);box-shadow:inset 0 0 0 1.5px var(--signal),0 0 0 4px rgba(255,106,43,.12);color:var(--text3)}
.pop .find span{flex:1}
.pop .find .caret{flex:0 0 1.5px;height:16px;background:var(--signal);margin-right:-6px;animation:blink 1.1s steps(1) infinite}@keyframes blink{50%{opacity:0}}
.grp{padding:8px 10px 4px;font-size:12px;color:var(--text3)}
.it{display:flex;align-items:center;gap:10px;height:40px;padding:0 10px;border-radius:9px;font-weight:550}
.it:hover,.it.hl{background:var(--hover)}
[data-theme=dark] .it.hl{background:rgba(166,180,214,.10)}
.it .key{margin-left:2px}
.it .ok{margin-left:auto;color:var(--signal-text)}
.it .i{color:var(--text2)}
.it kbd{margin-left:auto}
.div{height:1px;background:var(--line);margin:4px 6px}
.who{display:flex;align-items:center;gap:12px;padding:10px 10px 12px}
.who b{display:block;font-weight:650}.who span{font-size:12.5px;color:var(--text3)}
.th{padding:8px 10px 10px}
.th-h{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px}
.th-h b{font-weight:600}.th-h span{font-size:12px;color:var(--text3)}
.seg3{display:grid;grid-template-columns:repeat(3,1fr);padding:3px;border-radius:10px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line)}
.seg3 button{display:flex;align-items:center;justify-content:center;gap:6px;height:30px;border-radius:7px;color:var(--text2);font-weight:550;font-size:13px}
.seg3 button[aria-pressed=true]{background:var(--card);color:var(--text);box-shadow:var(--sh-card)}
.seg3 .i{opacity:.8}
.anchor{box-shadow:var(--sh-hover)!important;background:var(--card)!important}
.me.anchor{background:var(--card)!important}

/* collapsed rail */
.rail{position:absolute;left:0;top:0;bottom:0;width:64px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 0 12px;background:var(--console);box-shadow:inset -1px 0 0 var(--line)}
.rail .r{position:relative;display:grid;place-items:center;width:40px;height:38px;border-radius:9px;color:var(--text2)}
.rail .r:hover{background:var(--hover)}
.rail .r[aria-current]{background:var(--card);color:var(--signal);box-shadow:var(--sh-card)}
[data-theme=light] .rail .r[aria-current]{color:var(--signal-text)}
.rail .r[aria-current]::before{content:'';position:absolute;left:-12px;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:var(--signal);box-shadow:0 0 14px 1px var(--signal-glow)}
.rail .sepr{width:28px;height:1px;background:var(--line);margin:8px 0}
.tip{position:absolute;left:54px;top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:8px;height:30px;padding:0 10px;border-radius:8px;background:var(--text);color:var(--bg);font-size:13px;font-weight:600;white-space:nowrap;box-shadow:0 8px 20px -8px rgba(0,0,0,.5)}
.tip kbd{color:inherit;box-shadow:inset 0 0 0 1px currentColor}
.phone{position:relative;width:390px;height:640px;border-radius:30px;overflow:hidden;background:var(--bg);box-shadow:var(--sh-pop),0 0 0 8px var(--console),0 0 0 9px var(--line2)}
.mbar{display:flex;align-items:center;gap:10px;height:56px;padding:0 14px;border-bottom:1px solid var(--line)}
.mbody{padding:16px}
.mbody .title{font-size:32px;line-height:32px}
.mcard{margin-top:10px;padding:12px;border-radius:10px;background:var(--card);box-shadow:var(--sh-card)}
.mcard p{margin:6px 0 0;font-weight:550}
.mscrim{position:absolute;inset:0;background:var(--scrim)}
.slide{position:absolute;left:0;top:0;bottom:0;width:300px;display:flex;flex-direction:column;gap:2px;padding:14px 12px 16px;background:var(--console);box-shadow:24px 0 60px -20px rgba(0,0,0,.6),inset -1px 0 0 var(--line);animation:slidein .26s cubic-bezier(.2,.8,.2,1)}
@keyframes slidein{from{transform:translateX(-100%)}}
.slide .brand{margin-bottom:12px}
.slide .brand .ib{margin-left:auto}
`;

const cardMini = (k, t, title, st) => `<div class="mcard"><div style="display:flex;align-items:center;gap:7px">${type(t)}${key('FLT', k)}<span class="grow"></span>${glyph(st, 14)}</div><p>${title}</p></div>`;

export default function html() {
  // (a) switcher
  const a = `<div class="fr"><h2>Project switcher</h2><p>Opens from the project button. Typing filters at once; arrow keys move, Enter switches.</p>
<div class="scr" style="width:360px;height:560px">${sidebar('board').replace('class="proj"', 'class="proj anchor" aria-expanded="true"')}
<div class="slice"><h1 class="title">Board</h1><div class="ghostcard"></div><div class="ghostcard"></div></div>
<div class="pop" style="left:12px;top:106px;width:330px;transform-origin:top left" role="menu">
<label class="find">${ic('search', 16)}<span class="caret"></span><span>Find a project</span><kbd>Esc</kbd></label>
<div class="grp">Recent</div>
<div class="it">${tile('FLT', 26)}Fleet<span class="key">FLT</span><span class="ok">${ic('check', 18)}</span></div>
<div class="it hl">${tile('HRB', 26)}Harbour<span class="key">HRB</span><kbd>Enter</kbd></div>
<div class="it">${tile('DPT', 26)}Depot<span class="key">DPT</span></div>
<div class="it">${tile('YRD', 26)}Yard<span class="key">YRD</span></div>
<div class="div"></div>
<div class="it">${ic('projects', 18)}All projects<kbd>G P</kbd></div>
</div></div></div>`;

  // (b) account menu
  const b = `<div class="fr"><h2>Account menu</h2><p>Opens upward from the account row. Theme is a setting, so it is a labelled control, not three menu items.</p>
<div class="scr" style="width:360px;height:560px">${sidebar('board').replace('class="me"', 'class="me anchor" aria-expanded="true"')}
<div class="slice"><h1 class="title">Board</h1><div class="ghostcard"></div><div class="ghostcard"></div></div>
<div class="pop" style="left:12px;bottom:64px;width:320px;transform-origin:bottom left" role="menu">
<div class="who">${face('anna', 36)}<div><b>Anna K.</b><span>anna@example.com</span></div></div>
<div class="div"></div>
<div class="th"><div class="th-h"><b>Theme</b><span>Auto follows your system</span></div>
<div class="seg3" role="group" aria-label="Theme"><button type="button" aria-pressed="false">${ic('sun', 15)}Light</button><button type="button" aria-pressed="false">${ic('moon', 15)}Dark</button><button type="button" aria-pressed="true">${ic('panel', 15)}Auto</button></div></div>
<div class="div"></div>
<div class="it">${ic('assistant', 18)}Connect your assistant</div>
<div class="it">${ic('signout', 18)}Sign out</div>
</div></div></div>`;

  // (c) collapsed + slide-over
  const railItems = ['issues', 'backlog', 'board', 'members', 'settings'].map(n => `<a class="r" href="#" aria-label="${n}"${n === 'board' ? ' aria-current="page"' : ''}>${ic(n, 19)}${n === 'board' ? '<span class="tip">Board<kbd>G B</kbd></span>' : ''}</a>`).join('');
  const orgItems = ['projects', 'people', 'fields', 'assistant'].map(n => `<a class="r" href="#" aria-label="${n}">${ic(n, 19)}</a>`).join('');
  const side2 = sidebar('board').replace('<aside class="side"', '<aside class="slide"').replace('<span class="word">wilco</span></div>', `<span class="word">wilco</span><button class="ib" type="button" aria-label="Close menu">${ic('x', 18)}</button></div>`);
  const c = `<div class="fr"><h2>Collapsed, and on a phone</h2><p>Collapsed to icons with a name on hover. Under 900 px the same sidebar slides over the page.</p>
<div style="display:flex;gap:24px;align-items:flex-start">
<div class="scr" style="width:190px;height:560px"><nav class="rail" aria-label="Main">
<span style="margin-bottom:10px" class="beacon"><i></i><i></i><i></i>${logo(24)}</span>
<button class="r" type="button" aria-label="Switch project">${tile('FLT', 30)}</button>
<div class="sepr"></div>${railItems}<div class="sepr"></div>${orgItems}<span class="grow"></span>
<button class="r" type="button" aria-label="Account">${face('anna', 28)}</button>
<button class="r" type="button" aria-label="Expand the sidebar">${ic('panel', 18)}</button>
</nav></div>
<div class="phone"><div class="mbar"><button class="ib" type="button" aria-label="Menu">${ic('menu', 20)}</button>${tile('FLT', 24)}<b>Fleet</b><span class="grow"></span>${face('anna', 26)}</div>
<div class="mbody"><h1 class="title">Board</h1>${cardMini(452, 'bug', 'Fuel card report totals are off by one day', 'todo')}${cardMini(449, 'bug', 'Driver app loses the route after a call', 'prog')}${cardMini(440, 'task', 'Dispatcher map clusters stops too early', 'rev')}</div>
<div class="mscrim"></div>${side2}</div>
</div></div>`;

  const body = `<main class="canvas"><h1 class="title">Overlays</h1><p>The project switcher, the account menu, and the sidebar collapsed and as a slide-over. Popovers are translucent so you still see where they came from.</p>
<div class="frames">${a}${b}${c}</div></main>`;
  return page('Overlays, Night watch', css, body);
}
