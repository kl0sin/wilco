// Shared shell, tokens and marks for the direction C mockups. build.mjs inlines them into each standalone HTML file.

/* ---------- icons and marks ---------- */
const P = {
  issues: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r=".9"/><circle cx="4.5" cy="12" r=".9"/><circle cx="4.5" cy="17.5" r=".9"/>',
  backlog: '<rect x="4" y="4" width="16" height="5" rx="1.6"/><rect x="4" y="12" width="16" height="4" rx="1.4"/><path d="M4 20h9"/>',
  board: '<rect x="3.5" y="4" width="5" height="16" rx="1.6"/><rect x="10.5" y="4" width="5" height="11" rx="1.6"/><rect x="17.5" y="4" width="3.5" height="7" rx="1.4"/>',
  members: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>',
  projects: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  people: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
  fields: '<rect x="3.5" y="5" width="17" height="5" rx="1.6"/><rect x="3.5" y="14" width="17" height="5" rx="1.6"/><path d="M7 7.5h4M7 16.5h7"/>',
  assistant: '<path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5V21"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  updown: '<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  more: '<circle cx="5.5" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18.5" cy="12" r="1.1"/>',
  grip: '<circle cx="9" cy="6" r=".9"/><circle cx="15" cy="6" r=".9"/><circle cx="9" cy="12" r=".9"/><circle cx="15" cy="12" r=".9"/><circle cx="9" cy="18" r=".9"/><circle cx="15" cy="18" r=".9"/>',
  signout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.6"/><path d="M9.5 4.5v15"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2.2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  tag: '<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.3"/>',
  sprint: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18.5 3v4h-4M5.5 21v-4h4"/>',
  size: '<path d="M4 18 18 4M9 18h9V9"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.9-3.5 3.6-5.3 7-5.3s6.1 1.8 7 5.3"/>',
  building: '<path d="M4 20V6l7-2v16M11 9h9v11M7 8h1M7 12h1M7 16h1M14.5 12h2M14.5 16h2M3 20h18"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
  hide: '<path d="m7 9 5 5 5-5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  enter: '<path d="M19 5v7a3 3 0 0 1-3 3H6M10 11l-4 4 4 4"/>',
};
const ic = (n, s = 18, cls = 'i') => `<svg class="${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

const logo = (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="display:block;flex-shrink:0"><rect width="24" height="24" rx="6" fill="#FF6A2B"/><circle cx="12" cy="12" r="2.3" fill="#0B1020"/><path d="M8.6 8.6a4.8 4.8 0 0 0 0 6.8M15.4 8.6a4.8 4.8 0 0 1 0 6.8M6 6a8.5 8.5 0 0 0 0 12M18 6a8.5 8.5 0 0 1 0 12" stroke="#0B1020"/></svg>`;

const FACES = {
  anna: ['Anna K.', '50%', s => `<path d="M0 12.6V0H24V12.6C18.6 12.6 13.4 10 10.8 6.4 9 9.6 5 12.4 0 12.6Z" fill="#7A1A52"/><circle cx="8.3" cy="14.6" r="1.9" fill="#3D0A2B"/><circle cx="15.7" cy="14.6" r="1.9" fill="#3D0A2B"/><path d="M9.2 18.2q2.8 2.2 5.6 0" fill="none" stroke-width="2" stroke-linecap="round" stroke="#3D0A2B"/>`, '#F25AB4'],
  piotr: ['Piotr', '30%', s => `<path d="M8 0H24V16C19 13 12.5 8 8 0Z" fill="#7A3500"/><rect x="4.6" y="12.6" width="5.6" height="2.4" rx="1.2" fill="#3D1A00"/><rect x="13.4" y="12.6" width="5.6" height="2.4" rx="1.2" fill="#3D1A00"/><rect x="10" y="17.6" width="4" height="2.4" rx="1.2" fill="#3D1A00"/>`, '#FF8A2A'],
  jan: ['Jan S.', '38%', s => `<g fill="none" stroke-width="2.2" stroke="#0A2148"><circle cx="7.6" cy="11" r="3.9"/><circle cx="16.4" cy="11" r="3.9"/><path d="M11.5 11h1"/><path d="M9.8 18.2h4.4" stroke-linecap="round"/></g><circle cx="7.6" cy="11.2" r="1.3" fill="#0A2148"/><circle cx="16.4" cy="11.2" r="1.3" fill="#0A2148"/>`, '#4A9DFF'],
  tom: ['Tom R.', '50%', s => `<path d="M12 0H0V24H12Z" fill="#065A50"/><circle cx="7.4" cy="11.4" r="2.1" fill="#22C4B0"/><circle cx="16.6" cy="11.4" r="2.1" fill="#03302B"/><path d="M12 17.6h4.6" fill="none" stroke-width="2.2" stroke-linecap="round" stroke="#03302B"/><path d="M7.4 17.6H12" fill="none" stroke-width="2.2" stroke-linecap="round" stroke="#22C4B0"/>`, '#22C4B0'],
};
const face = (who, s = 22) => { const [name, r, d, bg] = FACES[who]; return `<svg class="face" width="${s}" height="${s}" viewBox="0 0 24 24" role="img" aria-label="${name}" style="display:block;flex-shrink:0;background:${bg};border-radius:${r}">${d(s)}</svg>`; };

const PROJ = { FLT: ['Fleet', '#D6339A', '#7A1257'], HRB: ['Harbour', '#0E9C8E', '#05524A'], DPT: ['Depot', '#7B5CF0', '#3A2591'], YRD: ['Yard', '#D98A00', '#7A4A00'] };
const tile = (k, s = 30) => { const [, c, sh] = PROJ[k]; return `<span class="tile" style="width:${s}px;height:${s}px;background:${c};border-radius:${Math.round(s * .3)}px;font-size:${Math.round(s * .42)}px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 0H24V15C19 12 13 7 9 0Z" fill="${sh}" opacity=".55"/></svg><b>${k}</b></span>`; };

const ST = { todo: ['To do', 'todo'], prog: ['In progress', 'prog'], rev: ['Code review', 'rev'], rqa: ['Ready for QA', 'rqa'], qa: ['In QA', 'qa'], done: ['Done', 'done'], closed: ['Closed', 'closed'] };
function glyph(s, sz = 16) {
  const c = `var(--st-${s})`;
  const o = `<svg class="glyph" width="${sz}" height="${sz}" viewBox="0 0 16 16" aria-hidden="true" style="color:${c}">`;
  if (s === 'todo') return o + `<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.4 2.1"/></svg>`;
  if (s === 'done') return o + `<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m4.9 8.2 2.1 2.1 4.2-4.3" fill="none" stroke="var(--card)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (s === 'closed') return o + `<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m5.6 5.6 4.8 4.8M10.4 5.6l-4.8 4.8" stroke="var(--card)" stroke-width="1.7" stroke-linecap="round"/></svg>`;
  const f = { prog: .5, rev: .75, rqa: .875, qa: 1 }[s];
  let inner;
  if (f >= 1) inner = `<circle cx="8" cy="8" r="3.9" fill="currentColor"/>`;
  else { const a = f * 2 * Math.PI, x = 8 + 3.9 * Math.sin(a), y = 8 - 3.9 * Math.cos(a); inner = `<path d="M8 8V4.1A3.9 3.9 0 ${f > .5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z" fill="currentColor"/>`; }
  return o + `<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/>${inner}</svg>`;
}
const type = (t, s = 16) => t === 'bug'
  ? `<svg class="ty" width="${s}" height="${s}" viewBox="0 0 16 16" role="img" aria-label="Bug"><rect x="1" y="1" width="14" height="14" rx="4" fill="var(--type-bug)"/><circle cx="8" cy="8.6" r="2.7" fill="var(--on-type)"/><path d="M8 4.3v1.5" stroke="var(--on-type)" stroke-width="1.6" stroke-linecap="round"/></svg>`
  : `<svg class="ty" width="${s}" height="${s}" viewBox="0 0 16 16" role="img" aria-label="Task"><rect x="1" y="1" width="14" height="14" rx="4" fill="var(--type-task)"/><path d="m4.6 8.2 2.3 2.3 4.6-4.7" fill="none" stroke="var(--on-type)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function prio(p, s = 16) {
  if (p === 'urgent') return `<svg class="prio" width="${s}" height="${s}" viewBox="0 0 16 16" role="img" aria-label="Urgent"><rect x="1" y="1" width="14" height="14" rx="4" fill="var(--signal)"/><path d="M8 4.2v4.6" stroke="var(--on-signal)" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="11.6" r="1.15" fill="var(--on-signal)"/></svg>`;
  const n = { high: 3, medium: 2, low: 1 }[p];
  const bars = [[2, 9], [6.5, 6], [11, 3]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="3" height="${13.5 - y}" rx="1" fill="${i < n ? 'var(--text2)' : 'var(--line3)'}"/>`).join('');
  return `<svg class="prio" width="${s}" height="${s}" viewBox="0 0 16 16" role="img" aria-label="${p[0].toUpperCase() + p.slice(1)} priority">${bars}</svg>`;
}
const key = (k, n) => `<span class="key">${k}-<b>${n}</b></span>`;
const meter = (past = 7, total = 10) => `<span class="meter" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < past ? 'p' : i === past ? 'now' : ''}"></i>`).join('')}</span>`;

/* ---------- shared CSS ---------- */
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@700..900&family=Big+Shoulders+Stencil:wght@700..900&family=Martian+Mono:wdth,wght@75..112.5,400..700&family=Schibsted+Grotesk:ital,wght@0,400..800;1,400..600&display=swap">`;

const CSS = `
/* ===== tokens: night watch (dark) ===== */
:root,[data-theme=dark]{color-scheme:dark;
--bg:#0B1020;--console:#080C18;--well:#0F1628;--card:#161E35;--card-hi:#1B2440;--hover:#141C31;
--pop:rgba(24,32,58,.88);--scrim:rgba(4,7,15,.62);
--line:rgba(166,180,214,.13);--line2:rgba(166,180,214,.24);--line3:rgba(166,180,214,.30);
--text:#E9EDF7;--text2:#B4BDD4;--text3:#8E98B3;
--signal:#FF6A2B;--signal-text:#FF8A55;--on-signal:#0B1020;--signal-glow:rgba(255,106,43,.55);
--on-type:#0B1020;--type-task:#6FA0FF;--type-bug:#FF6B86;
--st-todo:#8E97AD;--st-prog:#EDC044;--st-rev:#5B93FF;--st-rqa:#F06BCF;--st-qa:#2CC4BC;--st-done:#3CC27A;--st-closed:#8E97AD;
--sh-card:0 0 0 1px var(--line),inset 0 1px 0 rgba(255,255,255,.045),0 2px 5px rgba(0,0,0,.32);
--sh-hover:0 0 0 1px var(--line2),inset 0 1px 0 rgba(255,255,255,.07),0 12px 26px -8px rgba(0,0,0,.75);
--sh-lift:0 0 0 1.5px rgba(255,106,43,.75),0 34px 60px -14px rgba(0,0,0,.85),0 0 46px -6px rgba(255,106,43,.35);
--sh-pop:0 0 0 1px var(--line2),0 28px 70px -18px rgba(0,0,0,.85),0 8px 20px -8px rgba(0,0,0,.5);
--glow:1;--lamp:12%;--beam:rgba(255,140,80,.13);--beam2:rgba(255,214,190,.10)}
/* ===== tokens: day watch (light) ===== */
[data-theme=light]{color-scheme:light;
--bg:#F2F4F9;--console:#E9EDF5;--well:#E6EAF2;--card:#FFFFFF;--card-hi:#FFFFFF;--hover:#DFE4EE;
--pop:rgba(255,255,255,.9);--scrim:rgba(13,21,48,.30);
--line:rgba(13,21,48,.10);--line2:rgba(13,21,48,.19);--line3:rgba(13,21,48,.24);
--text:#0D1530;--text2:#3A4564;--text3:#566180;
--signal:#FF6A2B;--signal-text:#C2410C;--on-signal:#0D1530;--signal-glow:rgba(255,106,43,.45);
--on-type:#FFFFFF;--type-task:#2F6BEB;--type-bug:#D6334F;
--st-todo:#6B7590;--st-prog:#A87800;--st-rev:#2F6BEB;--st-rqa:#C2399F;--st-qa:#0A8F89;--st-done:#1C8F50;--st-closed:#6B7590;
--sh-card:0 0 0 1px rgba(13,21,48,.09),0 1px 2px rgba(13,21,48,.06),0 3px 10px -4px rgba(13,21,48,.10);
--sh-hover:0 0 0 1px rgba(13,21,48,.16),0 14px 28px -12px rgba(13,21,48,.30);
--sh-lift:0 0 0 1.5px #FF6A2B,0 36px 60px -18px rgba(13,21,48,.45),0 0 0 6px rgba(255,106,43,.14);
--sh-pop:0 0 0 1px rgba(13,21,48,.12),0 28px 64px -20px rgba(13,21,48,.40),0 6px 16px -8px rgba(13,21,48,.18);
--glow:0;--lamp:8%;--beam:rgba(255,106,43,.10);--beam2:rgba(255,255,255,.5)}

*{box-sizing:border-box}html,body{margin:0}
body{background:var(--bg);color:var(--text);font:14px/20px 'Schibsted Grotesk',system-ui,sans-serif;-webkit-font-smoothing:antialiased;transition:background-color .3s,color .3s}
button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;padding:0}
a{color:inherit;text-decoration:none}
:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.i{display:block;flex-shrink:0}.grow{flex:1}
.t2{color:var(--text2)}.t3{color:var(--text3)}
.key{font:500 11.5px/1 'Martian Mono',ui-monospace,monospace;font-stretch:87.5%;color:var(--text3);letter-spacing:-.01em;white-space:nowrap}
.key b{color:var(--text);font-weight:700}
kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;border-radius:5px;font:600 10.5px/1 'Martian Mono',monospace;font-stretch:87.5%;color:var(--text2);box-shadow:inset 0 0 0 1px var(--line3)}
.tile{position:relative;display:inline-grid;place-items:center;flex-shrink:0;overflow:hidden;color:#fff}
.tile svg{position:absolute;inset:0;width:100%;height:100%}
.tile b{position:relative;font-family:'Big Shoulders',sans-serif;font-weight:800;letter-spacing:.02em;line-height:1}
.glyph{display:block;flex-shrink:0}
[data-theme=dark] .lit .glyph{filter:drop-shadow(0 0 5px currentColor)}

/* ===== shell ===== */
.shell{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:100vh;background:linear-gradient(90deg,var(--console) 239px,var(--line) 239px 240px,transparent 240px)}
.side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:2px;padding:14px 12px 12px;background:var(--console);box-shadow:inset -1px 0 0 var(--line);overflow:hidden;z-index:3}
.side::before{content:'';position:absolute;left:-150px;top:-170px;width:460px;height:400px;background:radial-gradient(closest-side,rgba(255,106,43,.12),transparent);pointer-events:none}
[data-theme=light] .side::before{background:radial-gradient(closest-side,rgba(255,106,43,.10),transparent)}
.brand{position:relative;display:flex;align-items:center;gap:10px;height:30px;padding:0 9px;margin-bottom:12px}
.brand .word{font:800 23px/1 'Big Shoulders',sans-serif;letter-spacing:.01em;margin-top:-2px}
.beacon{position:relative;width:22px;height:22px}
.beacon i{position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 1.5px var(--signal);opacity:0;animation:ring 9s cubic-bezier(.15,.55,.3,1) infinite}
.beacon i:nth-child(2){animation-delay:-3s}.beacon i:nth-child(3){animation-delay:-6s}
.beacon svg{position:relative}
@keyframes ring{0%{transform:scale(.9);opacity:.38}100%{transform:scale(9);opacity:0}}
[data-theme=light] .beacon i{box-shadow:0 0 0 1.5px rgba(255,106,43,.8)}
.proj{position:relative;display:flex;align-items:center;gap:10px;width:100%;padding:7px 8px;border-radius:11px;background:var(--card);box-shadow:var(--sh-card);text-align:left;transition:box-shadow .16s}
.proj:hover{box-shadow:var(--sh-hover)}
.proj .nm{display:flex;flex-direction:column;min-width:0;flex:1}
.proj .nm b{font-weight:650;line-height:18px}.proj .nm .key{font-size:10.5px}
.proj .i{color:var(--text3)}
.navg{display:flex;flex-direction:column;gap:2px;margin-top:14px}
.nav{position:relative;display:flex;align-items:center;gap:12px;height:36px;padding:0 10px;border-radius:9px;color:var(--text2);font-weight:500;transition:background-color .16s,color .16s}
.nav .i{opacity:.85;transition:color .16s,transform .2s cubic-bezier(.34,1.56,.64,1)}
.nav:hover{background:var(--hover);color:var(--text)}
.nav:hover .i{transform:scale(1.08)}
.nav::before{content:'';position:absolute;left:-12px;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:var(--signal);opacity:0;transform:scaleY(.3);transition:opacity .2s,transform .22s cubic-bezier(.2,.8,.2,1)}
.nav:hover::before{opacity:.35;transform:scaleY(.6)}
.nav[aria-current]{background:var(--card);color:var(--text);font-weight:650;box-shadow:var(--sh-card)}
.nav[aria-current] .i{color:var(--signal);opacity:1}
[data-theme=light] .nav[aria-current] .i{color:var(--signal-text)}
.nav[aria-current]::before{opacity:1;transform:none;box-shadow:0 0 14px 1px var(--signal-glow)}
.sep{height:1px;background:var(--line);margin:12px 10px 0}
.me{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border-radius:11px;text-align:left;transition:background-color .16s}
.me:hover{background:var(--hover)}
.me .nm{display:flex;flex-direction:column;flex:1;min-width:0}.me .nm b{font-weight:600;line-height:18px}.me .nm span{font-size:12px;line-height:16px;color:var(--text3)}
.me .i{color:var(--text3)}

.main{min-width:0;display:flex;flex-direction:column;padding:22px 28px 0;background:radial-gradient(900px 420px at 0 0,rgba(255,106,43,calc(var(--glow)*.035)),transparent 70%)}
.ph{display:flex;align-items:center;gap:16px;min-height:44px}
.title{margin:0;font:800 42px/40px 'Big Shoulders Stencil','Big Shoulders',sans-serif;letter-spacing:.012em}
.ctx{display:flex;align-items:center;gap:10px;height:32px;padding:0 12px;border-radius:9px;box-shadow:inset 0 0 0 1px var(--line2);color:var(--text2);white-space:nowrap}
.ctx b{color:var(--text);font-weight:650}
.meter{display:inline-flex;gap:2px;align-items:center}
.meter i{width:3px;height:12px;border-radius:1.5px;background:var(--line3)}
.meter i.p{background:var(--text2)}
.meter i.now{background:var(--signal);box-shadow:0 0 8px var(--signal-glow);height:14px}
.seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line)}
.seg button{height:28px;padding:0 12px;border-radius:7px;color:var(--text2);font-weight:550;transition:background-color .16s,color .16s}
.seg button:hover{color:var(--text)}
.seg button[aria-pressed=true]{background:var(--card);color:var(--text);box-shadow:var(--sh-card)}
.btn{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:9px;font-weight:650;white-space:nowrap;transition:filter .16s,box-shadow .2s,transform .16s}
.btn.primary{background:var(--signal);color:var(--on-signal);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 8px 22px -10px var(--signal-glow)}
.btn.primary:hover{filter:brightness(1.05);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 10px 28px -8px var(--signal-glow)}
.btn.primary:active{transform:translateY(1px)}
.btn.primary kbd{color:var(--on-signal);box-shadow:inset 0 0 0 1px rgba(11,16,32,.35)}
.btn.ghost{color:var(--text);box-shadow:inset 0 0 0 1px var(--line2)}
.btn.ghost:hover{background:var(--hover)}
.btn.quiet{color:var(--text2)}.btn.quiet:hover{background:var(--hover);color:var(--text)}
.ib{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:8px;color:var(--text2)}
.ib:hover{background:var(--hover);color:var(--text)}
.filters{display:flex;align-items:center;gap:8px;margin-top:16px}
.search{display:flex;align-items:center;gap:8px;width:280px;height:34px;padding:0 10px;border-radius:9px;background:var(--well);box-shadow:inset 0 0 0 1px var(--line2);color:var(--text3)}
.search span{flex:1}
.fb{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 10px 0 12px;border-radius:9px;color:var(--text2);box-shadow:inset 0 0 0 1px var(--line2);font-weight:550;transition:background-color .16s,color .16s}
.fb:hover{background:var(--hover);color:var(--text)}
.fb .i{opacity:.7}
.fb.on{color:var(--text);box-shadow:inset 0 0 0 1px var(--line3);background:var(--card)}
.stack-faces{display:inline-flex}.stack-faces .face{box-shadow:0 0 0 2px var(--bg)}.stack-faces .face+.face{margin-left:-5px}
.chip{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:6px;font-size:12px;font-weight:550;line-height:1;color:var(--text2);box-shadow:inset 0 0 0 1px var(--line2);white-space:nowrap}
.size{font:650 10.5px/1 'Martian Mono',monospace;font-stretch:87.5%;padding:0 6px}

.themer{position:fixed;right:18px;bottom:18px;z-index:60;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--pop);color:var(--text);box-shadow:var(--sh-pop);backdrop-filter:blur(12px);transition:transform .2s cubic-bezier(.34,1.56,.64,1)}
.themer:hover{transform:rotate(-12deg) scale(1.06)}
.themer .sun{display:none}[data-theme=dark] .themer .sun{display:block}[data-theme=dark] .themer .moon{display:none}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition-duration:.01ms!important}.beacon i:first-child{opacity:.25;transform:scale(2.2)}.sweep{display:none}.card:hover,.nav:hover .i,.themer:hover{transform:none}}
`;

const THEME_JS = `<script>
(function(){var p=new URLSearchParams(location.search).get('theme');if(p)document.documentElement.dataset.theme=p;})();
document.addEventListener('click',function(e){var t=e.target.closest('.themer');if(!t)return;
var h=document.documentElement,next=h.dataset.theme==='dark'?'light':'dark',go=function(){h.dataset.theme=next};
if(!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches)return go();
var r=t.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,R=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
document.startViewTransition(go).ready.then(function(){h.animate({clipPath:['circle(0px at '+x+'px '+y+'px)','circle('+R+'px at '+x+'px '+y+'px)']},{duration:520,easing:'cubic-bezier(.4,0,.2,1)',pseudoElement:'::view-transition-new(root)'})});});
</script>`;
const themer = `<button class="themer" type="button" aria-label="Switch between light and dark" title="Switch theme">${ic('sun', 18, 'i sun')}${ic('moon', 18, 'i moon')}</button>`;

function page(title, css, body) {
  return `<!doctype html>
<html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${FONTS}
<style>${CSS}${css}</style>${THEME_JS}</head>
<body>${body}${themer}</body></html>`;
}

/* ---------- sidebar ---------- */
const PROJECT_VIEWS = [['issues', 'Issues'], ['backlog', 'Backlog'], ['board', 'Board'], ['members', 'Members'], ['settings', 'Settings']];
const ORG = [['projects', 'Projects'], ['people', 'People'], ['fields', 'Custom fields'], ['assistant', 'Connect your assistant']];
function sidebar(active, extra = '') {
  const nav = ([n, l]) => `<a class="nav" href="#"${n === active ? ' aria-current="page"' : ''}>${ic(n)}<span>${l}</span></a>`;
  return `<aside class="side" aria-label="Main">
<div class="brand"><span class="beacon" aria-hidden="true"><i></i><i></i><i></i>${logo(22)}</span><span class="word">wilco</span></div>
<button class="proj" type="button" aria-haspopup="menu">${tile('FLT', 32)}<span class="nm"><b>Fleet</b><span class="key">FLT</span></span>${ic('updown', 16)}</button>
<nav class="navg" aria-label="Fleet">${PROJECT_VIEWS.map(nav).join('')}</nav>
<div class="sep"></div>
<nav class="navg" aria-label="Organisation" style="margin-top:10px">${ORG.map(nav).join('')}</nav>
<div class="grow"></div>
<button class="me" type="button" aria-haspopup="menu">${face('anna', 30)}<span class="nm"><b>Anna K.</b><span>anna@example.com</span></span>${ic('updown', 16)}</button>
${extra}</aside>`;
}

export { ic, logo, face, tile, glyph, type, prio, key, meter, page, sidebar, ST, PROJ };

