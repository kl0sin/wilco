// Shared shell: motion constants, theme reveal, command menu, toast, Escape order.
// Every duration and easing used in the prototype lives here, so the README table matches it.
const M = {
  ease: 'cubic-bezier(.2,0,0,1)',          // standard out
  spring: 'cubic-bezier(.34,1.32,.64,1)',  // small overshoot, settles
  lift: 160,      // pick-up: scale, tilt, rim
  room: 180,      // other cards making room (FLIP)
  preview: 180,   // live preview fades and grows in
  settle: 280,    // card flies into its slot (spring)
  back: 220,      // card returns to its origin
  ring: 700,      // orange ring fades after a landing
  reveal: 560,    // theme circle
  toast: 4200,    // how long a toast stays
};
const rm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const layers = []; // open things, topmost last; Escape closes only the topmost

function typing(e) { const t = e.target; return t.closest && t.closest('input, textarea, [contenteditable=true]'); }

// ---- theme: a circle of the new theme grows from the control ----
function setTheme(next) { root.dataset.theme = next; document.querySelectorAll('[data-theme-toggle]').forEach(b => b.setAttribute('aria-label', 'Switch to the ' + (next === 'dark' ? 'light' : 'dark') + ' theme')); }
function toggleTheme(from) {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  if (!document.startViewTransition || rm()) { setTheme(next); return Promise.resolve(); }
  const r = from ? from.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => setTheme(next));
  vt.ready.then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
    { duration: M.reveal, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' }));
  return vt.finished;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-theme-toggle]'); if (b) toggleTheme(b); });
setTheme(root.dataset.theme || 'light');

// ---- toast ----
let toastTimer;
function toast(html, undo) {
  const t = document.getElementById('toast'); if (!t) return;
  t.innerHTML = html + (undo ? '<button class="undo" type="button"><svg class="i i-s"><use href="#i-undo"/></svg>Undo<span class="kbd">Z</span></button>' : '');
  if (undo) t.querySelector('.undo').onclick = () => { hideToast(); undo(); };
  t._undo = undo || null;
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, M.toast);
}
function hideToast() { const t = document.getElementById('toast'); if (t) { t.classList.remove('on'); t._undo = null; } }

// ---- command menu ----
const cmdk = document.getElementById('cmdk');
function openCmdk() {
  if (!cmdk || cmdk.classList.contains('on')) return;
  cmdk.classList.add('on'); cmdk.setAttribute('aria-hidden', 'false'); root.dataset.cmdk = 'open';
  cmdk._back = document.activeElement; cmdk.querySelector('input').focus();
  layers.push({ el: cmdk, close: closeCmdk });
}
function closeCmdk() {
  if (!cmdk || !cmdk.classList.contains('on')) return;
  cmdk.classList.remove('on'); cmdk.setAttribute('aria-hidden', 'true'); delete root.dataset.cmdk;
  const i = layers.findIndex(l => l.el === cmdk); if (i > -1) layers.splice(i, 1);
  if (cmdk._back && cmdk._back.focus) cmdk._back.focus();
}
if (cmdk) {
  cmdk.addEventListener('mousedown', e => { if (e.target === cmdk) closeCmdk(); });
  cmdk.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const rows = [...cmdk.querySelectorAll('.cmdk-r')]; const i = rows.findIndex(r => r.getAttribute('aria-selected') === 'true');
    const n = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    rows.forEach((r, k) => r.setAttribute('aria-selected', k === n)); rows[n].scrollIntoView({ block: 'nearest' });
  });
  cmdk.addEventListener('mousemove', e => { const r = e.target.closest('.cmdk-r'); if (r) cmdk.querySelectorAll('.cmdk-r').forEach(x => x.setAttribute('aria-selected', x === r)); });
}
document.addEventListener('click', e => { if (e.target.closest('[data-cmdk-open]')) openCmdk(); });
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdk && cmdk.classList.contains('on') ? closeCmdk() : openCmdk(); return; }
  if (e.key === 'Escape' && layers.length && !e.defaultPrevented) { e.preventDefault(); layers[layers.length - 1].close(); return; }
  if (!e.metaKey && !e.ctrlKey && !e.altKey && !typing(e) && !layers.length && e.key.toLowerCase() === 'z') {
    const t = document.getElementById('toast'); if (t && t._undo) { const u = t._undo; hideToast(); u(); }
  }
});
window.wilco = { M, rm, layers, toast, hideToast, toggleTheme, openCmdk, closeCmdk, typing };
