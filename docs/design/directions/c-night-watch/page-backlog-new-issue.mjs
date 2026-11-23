import { ic, face, glyph, type, prio, key, meter, page, sidebar, tile } from './lib.mjs';

const BL = [
  [461, 'bug', 'Proof of delivery photo is rotated on older phones', ['android'], 'M', 'high', 'tom'],
  [462, 'task', 'Warn the dispatcher when a van is over its weight limit', ['web'], 'L', 'medium', 'jan'],
  [463, 'task', 'Show fuel card limits on the driver profile', ['reports'], 'S', 'medium', 'anna'],
  [464, 'bug', 'Stop notes lose line breaks after sync', ['sync'], 'S', 'low', 'piotr'],
  [465, 'task', 'Offline map tiles for the northern depots', ['driver app'], 'L', 'medium', null],
  [466, 'task', 'Let drivers report a blocked loading bay', ['driver app'], 'M', 'low', 'tom'],
  [467, 'bug', 'Weekly mileage export skips Sundays', ['reports'], 'S', 'high', 'anna'],
  [468, 'task', 'Remember the last used depot on the planner', ['web'], 'S', 'low', null],
  [469, 'task', 'Add a night shift filter to the driver list', ['web'], 'M', 'low', 'jan'],
];
const row = ([k, t, title, lb, sz, p, who]) => `<li class="br"><span class="grip">${ic('grip', 16)}</span>${type(t)}${key('FLT', k)}<span class="bt">${title}</span>${lb.map(l => `<span class="chip">${l}</span>`).join('')}<span class="chip size">${sz}</span>${prio(p)}${who ? face(who, 22) : '<span class="nobody" title="Unassigned"></span>'}</li>`;
const srow = (st, k, title, who) => `<li class="sr">${glyph(st, 14)}${key('FLT', k)}<span class="bt">${title}</span>${face(who, 20)}</li>`;

const css = `
.main{position:relative;height:100vh;overflow:hidden}
.bl{display:grid;grid-template-columns:minmax(0,1fr) 384px;gap:24px;margin-top:20px;align-items:start}
.panel{border-radius:14px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line);padding:4px}
.panel-h{display:flex;align-items:center;gap:8px;height:40px;padding:0 10px 0 12px}
.panel-h h2{margin:0;font-size:14px;font-weight:650}
.list{list-style:none;margin:0;padding:0;border-radius:11px;background:var(--card);box-shadow:var(--sh-card);overflow:hidden}
.br{display:flex;align-items:center;gap:10px;height:46px;padding:0 14px 0 6px;border-top:1px solid var(--line);transition:background-color .14s}
.br:first-child{border-top:0}
.br:hover{background:var(--hover)}
.grip{color:var(--text3);opacity:.5;display:grid}
.br:hover .grip{opacity:1}
.br .key{width:64px}
.bt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.nobody{width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line3);border:1.5px dashed transparent}
.hint{padding:10px 12px 8px;font-size:12.5px;color:var(--text3)}
.sprints{display:flex;flex-direction:column;gap:12px}
.sp{border-radius:14px;background:var(--card);box-shadow:var(--sh-card);padding:12px 12px 10px}
.sp.active{box-shadow:var(--sh-card),0 0 0 1px rgba(255,106,43,.35),0 0 30px -12px var(--signal-glow)}
.sp-h{display:flex;align-items:center;gap:8px}
.sp-h h3{margin:0;font-size:15px;font-weight:650}
.live{display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 7px;border-radius:6px;font-size:12px;font-weight:650;color:var(--signal-text);background:rgba(255,106,43,.12)}
.live::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--signal);box-shadow:0 0 8px var(--signal)}
.sp-m{display:flex;align-items:center;gap:10px;margin-top:6px;font-size:12.5px;color:var(--text3)}
.goal{margin:10px 0 8px;font-size:13px;color:var(--text2)}
.goal b{color:var(--text);font-weight:600}
.sl{list-style:none;margin:0;padding:0}
.sr{display:flex;align-items:center;gap:8px;height:36px;padding:0 4px;border-top:1px solid var(--line);font-size:13px}
.sr .key{font-size:11px;width:58px}
.drop{display:grid;place-items:center;height:44px;margin-top:8px;border-radius:9px;border:1.5px dashed var(--line3);font-size:12.5px;color:var(--text3)}

/* the New issue modal */
.scrim{position:fixed;inset:0;z-index:40;background:var(--scrim);backdrop-filter:saturate(.7);animation:fade .18s ease-out}
@keyframes fade{from{opacity:0}}
.modal{position:fixed;z-index:41;left:calc(50% + 120px);top:96px;width:860px;transform:translateX(-50%);border-radius:18px;background:var(--card);box-shadow:var(--sh-pop);overflow:hidden;animation:rise .24s cubic-bezier(.34,1.56,.64,1)}
[data-theme=dark] .modal{background:#182039}
.modal::before{content:'';position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,transparent 5%,rgba(255,106,43,.9) 30%,rgba(255,190,150,.9) 50%,rgba(255,106,43,.9) 70%,transparent 95%);opacity:calc(.35 + var(--glow) * .45)}
@keyframes rise{from{opacity:0;transform:translateX(-50%) translateY(8px) scale(.97)}}
.m-h{display:flex;align-items:center;gap:10px;height:56px;padding:0 12px 0 22px;border-bottom:1px solid var(--line)}
.m-h h2{margin:0;font-size:16px;font-weight:650}
.where{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 8px 0 6px;border-radius:8px;box-shadow:inset 0 0 0 1px var(--line2);font-weight:600;color:var(--text)}
.where .i{color:var(--text3)}
.m-b{display:grid;grid-template-columns:minmax(0,1fr) 300px}
.m-main{padding:20px 22px 18px}
.t-in{display:block;width:100%;font:650 22px/30px 'Schibsted Grotesk',sans-serif;letter-spacing:-.012em;color:var(--text)}
.caret{display:inline-block;width:2px;height:26px;margin-left:1px;vertical-align:-5px;background:var(--signal);animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.desc{margin-top:16px;border-radius:12px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line2)}
.desc .txt{padding:12px 14px 6px;min-height:210px;font-size:14.5px;line-height:23px;color:var(--text)}
.desc .txt p{margin:0 0 10px}
.desc .txt ul{margin:0 0 6px;padding-left:20px}
.desc .txt code{font:500 12.5px 'Martian Mono',monospace;font-stretch:87.5%;padding:1px 5px;border-radius:5px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
.tb{display:flex;align-items:center;gap:2px;padding:6px 8px;border-top:1px solid var(--line)}
.tb .ib{width:30px;height:28px}
.tb b,.tb em{font-size:14px}
.tb .t3{margin-left:auto;font-size:12px}
.m-side{padding:14px 12px 14px;background:var(--well);box-shadow:inset 1px 0 0 var(--line)}
.m-side h3{margin:4px 10px 8px;font-size:13px;font-weight:650;color:var(--text2)}
.pr{display:grid;grid-template-columns:84px 1fr;align-items:center;min-height:38px;padding:0 10px;border-radius:9px}
.pr:hover{background:var(--hover)}
.pr>span:first-child{color:var(--text3);font-size:13px}
.pr .v{display:flex;align-items:center;gap:7px;font-weight:550;flex-wrap:wrap}
.pr .add{color:var(--text3);font-weight:500}
.pr.focus{background:var(--card);box-shadow:var(--sh-card)}
.m-f{display:flex;align-items:center;gap:10px;height:62px;padding:0 14px 0 22px;border-top:1px solid var(--line)}
.sw{position:relative;width:34px;height:20px;border-radius:10px;background:var(--signal);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.sw::after{content:'';position:absolute;right:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.m-f label{display:flex;align-items:center;gap:10px;font-weight:550}
.btn kbd{margin-left:2px}

`;

export default function html() {
  const body = `<div class="shell">${sidebar('backlog')}
<main class="main" aria-hidden="true">
<div class="ph"><h1 class="title">Backlog</h1><span class="ctx"><b>Sprint 14</b>${meter(7, 10)}<span>3 days left</span></span><span class="grow"></span>
<button class="btn ghost" type="button">${ic('sprint', 16)}Plan a sprint</button>
<button class="btn primary" type="button">${ic('plus', 16)}New issue<kbd>C</kbd></button></div>
<div class="filters">
<label class="search">${ic('search', 16)}<span>Filter by title or key</span><kbd>/</kbd></label>
<button class="fb" type="button">Type${ic('down', 16)}</button><button class="fb" type="button">Assignee${ic('down', 16)}</button><button class="fb" type="button">Priority${ic('down', 16)}</button><button class="fb" type="button">Label${ic('down', 16)}</button>
</div>
<div class="bl">
<section class="panel" aria-label="Backlog">
<div class="panel-h"><h2>Backlog</h2><span class="t3">What is on top is worked on next. Drag to reorder or into a sprint.</span></div>
<ol class="list">${BL.map(row).join('')}</ol>
</section>
<section class="sprints" aria-label="Sprints">
<article class="sp active"><div class="sp-h">${ic('sprint', 18)}<h3>Sprint 14</h3><span class="live">Running</span><span class="grow"></span><button class="ib" type="button" aria-label="Sprint actions">${ic('more', 18)}</button></div>
<div class="sp-m">${meter(7, 10)}<span>Ends Thu 26 Nov, 3 days left</span></div>
<p class="goal"><b>Goal:</b> drivers never lose their route on the road.</p>
<ul class="sl">${srow('prog', 449, 'Driver app loses the route after a call', 'piotr')}${srow('rev', 440, 'Dispatcher map clusters stops too early', 'tom')}${srow('todo', 452, 'Fuel card report totals are off by one day', 'anna')}${srow('done', 428, 'Stop list sorts by postcode, not by route', 'jan')}</ul>
</article>
<article class="sp"><div class="sp-h">${ic('cal', 18)}<h3>Sprint 15</h3><span class="chip">Planned</span><span class="grow"></span><button class="btn ghost" type="button" style="height:30px;font-size:13px">Start sprint</button></div>
<div class="sp-m"><span>Mon 30 Nov to Fri 11 Dec</span></div>
<ul class="sl" style="margin-top:8px">${srow('todo', 457, 'Driver sign-in with a depot PIN', 'jan')}${srow('todo', 460, 'Bulk reassign stops between vans', 'tom')}</ul>
<div class="drop">Drag issues here from the backlog</div>
</article>
</section>
</div>
</main></div>
<div class="scrim"></div>
<section class="modal" role="dialog" aria-modal="true" aria-labelledby="ni">
<header class="m-h"><h2 id="ni">New issue</h2><span class="t3">in</span><button class="where" type="button">${tile('FLT', 20)}Fleet${ic('down', 15)}</button><span class="grow"></span><kbd>Esc</kbd><button class="ib" type="button" aria-label="Close">${ic('x', 18)}</button></header>
<div class="m-b">
<div class="m-main">
<div class="t-in" role="textbox" aria-label="Title">Proof of delivery photo is rotated on older phones<span class="caret"></span></div>
<div class="desc">
<div class="txt"><p>Photos taken in portrait on Android 10 and older arrive in the dispatcher view turned 90 degrees.</p>
<ul><li>Happens with the camera button on the stop card, not with the gallery.</li><li>The EXIF orientation is set, so we probably drop it in <code>PhotoUpload.compress()</code>.</li></ul></div>
<div class="tb"><button class="ib" type="button" aria-label="Bold"><b>B</b></button><button class="ib" type="button" aria-label="Italic"><em>I</em></button><button class="ib" type="button" aria-label="List">${ic('list', 17)}</button><button class="ib" type="button" aria-label="Code">${ic('code', 17)}</button><button class="ib" type="button" aria-label="Link">${ic('link', 17)}</button><span class="t3">Markdown works. Paste an image to attach it.</span></div>
</div>
</div>
<div class="m-side">
<h3>Properties</h3>
<div class="pr"><span>Type</span><span class="v">${type('bug')}Bug</span></div>
<div class="pr focus"><span>Priority</span><span class="v">${prio('high')}High<span class="grow"></span><kbd>P</kbd></span></div>
<div class="pr"><span>Size</span><span class="v"><span class="chip size">M</span>Medium</span></div>
<div class="pr"><span>Assignee</span><span class="v">${face('tom', 22)}Tom R.</span></div>
<div class="pr"><span>Labels</span><span class="v"><span class="chip">android</span><span class="add">${ic('plus', 14)}</span></span></div>
<div class="pr"><span>Sprint</span><span class="v">Backlog<span class="t3" style="font-weight:400">top of the list</span></span></div>
</div>
</div>
<footer class="m-f"><label><span class="sw" role="switch" aria-checked="true"></span>Create another</label><span class="t3">Keeps this open with the same properties</span><span class="grow"></span>
<button class="btn quiet" type="button">Cancel</button>
<button class="btn primary" type="button">Create issue<kbd>⌘ Enter</kbd></button></footer>
</section>
<script>(function(){var m=document.querySelector('.modal'),s=document.querySelector('.scrim');function show(v){m.hidden=s.hidden=!v}
document.addEventListener('keydown',function(e){if(e.key==='Escape')show(false)});
document.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var t=b.textContent.trim();if(b.matches('[aria-label=Close]')||t==='Cancel')show(false);if(t.indexOf('New issue')===0)show(true)});
document.querySelector('main').removeAttribute('aria-hidden');})();</script>`;
  return page('Backlog with New issue, Night watch', css, body);
}
