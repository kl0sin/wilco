import { ic, face, glyph, type, prio, key, page, sidebar } from './lib.mjs';

export const READING_CSS = `
/* reading pages: 720 reading column, 40 gap, 384 side panel = 1144, aligned left to the 28 px gutter */
.read{position:relative;display:grid;grid-template-columns:minmax(0,720px) 384px;column-gap:40px;align-items:start;max-width:1144px}
.guide{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,720px) 384px;column-gap:40px;height:22px;margin-bottom:18px;font-size:11.5px;line-height:1;color:var(--signal-text)}
.guide span{display:flex;align-items:center;justify-content:center;gap:6px;border:1px dashed color-mix(in srgb,var(--signal) 55%,transparent);border-top:0;border-radius:0 0 6px 6px;background:color-mix(in srgb,var(--signal) 5%,transparent)}
.guide em{position:absolute;right:0;top:-18px;font-style:normal;color:var(--text3);font-size:11.5px}
.guides{position:absolute;inset:0 0 -40px 0;pointer-events:none;display:grid;grid-template-columns:minmax(0,720px) 384px;column-gap:40px}
.guides i:first-child{background:linear-gradient(90deg,transparent 599px,color-mix(in srgb,var(--signal) 16%,transparent) 599px 600px,transparent 600px)}
.guides i{border-left:1px dashed color-mix(in srgb,var(--signal) 22%,transparent);border-right:1px dashed color-mix(in srgb,var(--signal) 22%,transparent)}
`;

const css = READING_CSS + `
.main{padding-top:40px;padding-bottom:64px}
.keyline{display:flex;align-items:center;gap:8px;height:24px}
.keyline .key{font-size:13px}
.keyline .ib{width:26px;height:26px}
.it{margin:10px 0 0;font:650 30px/37px 'Schibsted Grotesk',sans-serif;letter-spacing:-.016em;text-wrap:balance}
.acts{display:flex;align-items:center;gap:8px;margin-top:18px}
.status{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 10px 0 12px;border-radius:9px;font-weight:650;background:color-mix(in srgb,var(--st) 12%,var(--card));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--st) 55%,transparent),0 0 24px -10px color-mix(in srgb,var(--st) calc(var(--glow)*90%),transparent);transition:box-shadow .16s}
.status:hover{box-shadow:inset 0 0 0 1.5px var(--st),0 0 26px -8px color-mix(in srgb,var(--st) calc(var(--glow)*90%),transparent)}
.status .i{color:var(--text2)}
.next{display:inline-flex;align-items:center;gap:7px}
h2.sec{display:flex;align-items:center;gap:8px;margin:36px 0 10px;font-size:13px;line-height:20px;font-weight:650;color:var(--text2)}
h2.sec .btn{margin-left:auto;height:28px;padding:0 8px;font-size:13px}
.md{max-width:600px;font-size:16px;line-height:27px;color:var(--text)}
.md p{margin:0 0 14px}.md ol{margin:0 0 14px;padding-left:22px}.md li{margin:2px 0;padding-left:4px}
.md li::marker{color:var(--text3);font-variant-numeric:tabular-nums}
.md code{font:500 13px/1 'Martian Mono',monospace;font-stretch:87.5%;padding:2px 5px;border-radius:5px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line)}
.md pre{margin:0 0 16px;padding:12px 14px;border-radius:10px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/20px 'Martian Mono',monospace;font-stretch:87.5%;color:var(--text2);overflow:auto}
.md pre b{color:var(--st-rqa);font-weight:600}
.md strong{font-weight:650}
.tabs{display:flex;gap:2px;margin-left:auto}
.tabs button{height:28px;padding:0 10px;border-radius:7px;color:var(--text3);font-size:13px;font-weight:600}
.tabs button[aria-pressed=true]{color:var(--text);background:var(--card);box-shadow:var(--sh-card)}
.feed{position:relative;list-style:none;margin:0;padding:0}
.feed::before{content:'';position:absolute;left:13px;top:14px;bottom:56px;width:1.5px;background:var(--line)}
.ev{position:relative;display:grid;grid-template-columns:28px 1fr auto;column-gap:12px;align-items:start;padding:7px 0}
.ev .dot{width:28px;height:28px;display:grid;place-items:center}
.ev .face{box-shadow:0 0 0 3px var(--bg)}
.ev .txt{padding-top:4px;color:var(--text2);line-height:20px}
.ev .txt b{color:var(--text);font-weight:600}
.ev .txt .s{display:inline-flex;align-items:center;gap:5px;vertical-align:-3px;color:var(--text);font-weight:550}
.ev time{padding-top:4px;font-size:12.5px;color:var(--text3);white-space:nowrap}
.bubble{margin-top:8px;padding:10px 14px;border-radius:4px 12px 12px 12px;background:var(--card);box-shadow:var(--sh-card);color:var(--text);font-size:14.5px;line-height:22px}
.compose{display:flex;align-items:center;gap:12px;margin-top:10px;padding:8px 8px 8px 0}
.compose .field{flex:1;display:flex;align-items:center;height:42px;padding:0 14px;border-radius:10px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line2);color:var(--text3)}
.compose .field kbd{margin-left:auto}

.details{position:sticky;top:24px;padding:6px;border-radius:16px;background:var(--card);box-shadow:var(--sh-card)}
.details h2{display:flex;align-items:center;margin:0;padding:10px 12px 8px;font-size:14px;font-weight:650}
.dg{padding:4px 0;border-top:1px solid var(--line)}
.dg:first-of-type{border-top:0}
.dr{display:grid;grid-template-columns:116px 1fr 18px;align-items:center;min-height:38px;padding:0 10px 0 12px;border-radius:9px;transition:background-color .14s}
.dr:hover{background:var(--hover)}.dr.static:hover{background:none}.dr.static .v{font-weight:400;color:var(--text2)}
.dr>span:first-child{color:var(--text3)}
.dr .v{display:flex;align-items:center;gap:8px;min-width:0;font-weight:550;flex-wrap:wrap}
.dr .v .t3{font-weight:400}
.dr>.i{color:var(--text3);opacity:0;transition:opacity .14s}
.dr:hover>.i{opacity:1}
.custom{display:inline-flex;align-items:center;gap:5px}
.cust-chip{display:inline-flex;align-items:center;gap:6px}
.cust-chip i{width:8px;height:8px;border-radius:2px;background:#E39A2D}
.foot-meta{display:flex;justify-content:space-between;padding:10px 12px 6px;border-top:1px solid var(--line);font-size:12.5px;color:var(--text3)}
`;

export default function html() {
  const body = `<div class="shell">${sidebar('issues')}
<main class="main">
<div class="read" style="--st:var(--st-prog)">
<div class="guides" aria-hidden="true"><i></i><i></i></div>
<div class="guide" aria-hidden="true"><span>Reading column, 720 (prose stops at 600)</span><span>Side panel, 384 (gap 40)</span><em>Grid guide, not part of the page</em></div>
<article>
<div class="keyline">${type('bug')}${key('FLT', 449)}<button class="ib" type="button" aria-label="Copy the key">${ic('copy', 15)}</button></div>
<h1 class="it">Driver app loses the route after a call</h1>
<div class="acts">
<button class="status lit" type="button" aria-haspopup="menu">${glyph('prog')}In progress${ic('down', 16)}</button>
<button class="btn ghost next" type="button">${glyph('rev', 14)}Move to Code review</button>
<span class="grow"></span>
<button class="btn quiet" type="button">${ic('assistant', 16)}Copy line for assistant</button>
<button class="ib" type="button" aria-label="More actions">${ic('more', 18)}</button>
</div>

<h2 class="sec">Description<button class="btn quiet" type="button">${ic('edit', 14)}Edit</button></h2>
<div class="md">
<p>When a driver takes a phone call during navigation, the app drops the active route and opens the stop list. The driver then has to find the next stop again by hand, often parked at the side of the road.</p>
<p>Seen on Android 13 and 14 when the call screen opens on top of the app. iPhones keep the route.</p>
<ol><li>Start a route with at least three stops.</li><li>Take an incoming call and stay on it for about 20 seconds.</li><li>Hang up and return to the driver app.</li></ol>
<pre><b>E/RouteSession</b>: restore() returned null after onResume</pre>
<p><strong>Expected:</strong> the route resumes at the stop the driver was heading to, with the same turn instruction on screen.</p>
</div>

<h2 class="sec">Activity<div class="tabs" role="group" aria-label="Show"><button type="button" aria-pressed="true">All</button><button type="button" aria-pressed="false">Comments</button><button type="button" aria-pressed="false">Changes</button></div></h2>
<ol class="feed">
<li class="ev"><span class="dot">${face('anna', 28)}</span><div class="txt"><b>Anna K.</b> created this issue</div><time>Mon 16 Nov</time></li>
<li class="ev"><span class="dot">${face('jan', 28)}</span><div class="txt"><b>Jan S.</b> set the priority to <span class="s">${prio('urgent', 14)}Urgent</span></div><time>Tue 17 Nov</time></li>
<li class="ev"><span class="dot">${face('tom', 28)}</span><div class="txt"><b>Tom R.</b> commented<div class="bubble">The depot tablets on Harbour showed the same thing last week. HRB-212 might share the cause: both restore the session in <code style="font:500 12.5px 'Martian Mono',monospace;font-stretch:87.5%">onResume</code>.</div></div><time>Yesterday, 16:02</time></li>
<li class="ev"><span class="dot">${face('piotr', 28)}</span><div class="txt"><b>Piotr</b> moved this from <span class="s">${glyph('todo', 14)}To do</span> to <span class="s">${glyph('prog', 14)}In progress</span></div><time>3 hours ago</time></li>
</ol>
<div class="compose">${face('anna', 28)}<label class="field">Write a comment. Markdown works.</label></div>
</article>

<aside class="details" aria-label="Details">
<h2>Details</h2>
<div class="dg">
<div class="dr"><span>Status</span><span class="v lit">${glyph('prog')}In progress</span>${ic('down', 16)}</div>
<div class="dr"><span>Assignee</span><span class="v">${face('piotr', 22)}Piotr</span>${ic('down', 16)}</div>
<div class="dr"><span>Reporter</span><span class="v">${face('anna', 22)}Anna K.</span>${ic('down', 16)}</div>
</div>
<div class="dg">
<div class="dr"><span>Type</span><span class="v">${type('bug')}Bug</span>${ic('down', 16)}</div>
<div class="dr"><span>Priority</span><span class="v">${prio('urgent')}Urgent</span>${ic('down', 16)}</div>
<div class="dr"><span>Size</span><span class="v"><span class="chip size">L</span>Large</span>${ic('down', 16)}</div>
<div class="dr"><span>Sprint</span><span class="v">Sprint 14<span class="t3">ends Thu 26 Nov</span></span>${ic('down', 16)}</div>
<div class="dr"><span>Labels</span><span class="v"><span class="chip">android</span><span class="chip">navigation</span></span>${ic('edit', 14)}</div>
</div>
<div class="dg">
<div class="dr"><span class="custom">Customer</span><span class="v"><span class="cust-chip"><i></i>Example Freight</span></span>${ic('down', 16)}</div>
</div>
<div class="dg">
<div class="dr static"><span>Created</span><span class="v">Mon 16 Nov, 09:12</span><span></span></div>
<div class="dr static"><span>Updated</span><span class="v">3 hours ago</span><span></span></div>
</div>
</aside>
</div>
</main></div>`;
  return page('Issue, Night watch', css, body);
}
