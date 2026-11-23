// Drag engine shared by the board and the backlog. Pointer events only: the item is picked up anywhere,
// the origin stays as a ghost, the lane under the pointer lights, a live preview opens at the exact slot,
// refused lanes dim with their reason. Escape, a release outside every lane, pointercancel or window blur
// put the item back. Alt+Arrow moves a focused item. Reduced motion: no tilt, no scale, no flights.
// ponytail: no touch long-press, no virtualised lists; the real app needs both (see README).
function makeDrag(o) {
  const { M, rm, toast } = wilco;
  const html = document.documentElement;
  let s = null, swallowClick = false, raf = 0;
  const T = o.tilt ?? 1.5; // resting tilt in degrees; travel adds up to twice that
  html.dataset.drag = 'idle';
  const zones = () => [...o.board.querySelectorAll('[data-zone]')];
  const laneOf = z => z.closest('.lane');
  const isItem = c => c.matches(o.item) && !c.classList.contains('preview');
  const itemsIn = (z, except) => [...z.children].filter(c => isItem(c) && c !== except);
  const gapOf = z => parseFloat(getComputedStyle(z).rowGap) || 0;
  const label = z => z.dataset.zone;
  const keyHtml = it => { const [p, n] = it.dataset.key.split('-'); return `<span class="key">${p}-<b>${n}</b></span>`; };

  // FLIP: measure, mutate, then slide every item from where it was to where it is now.
  function flip(mutate) {
    const els = [...o.board.querySelectorAll(o.item)].filter(e => !e.classList.contains('preview'));
    if (rm()) { mutate(); return; }
    const before = new Map(els.map(e => [e, e.getBoundingClientRect()]));
    mutate();
    for (const [e, b] of before) {
      if (!e.isConnected || e.hidden) continue;
      e.getAnimations().forEach(a => a.id === 'room' && a.cancel());
      const a = e.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
      if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || !b.width || !a.width) continue;
      e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: M.room, easing: M.ease, id: 'room' });
    }
  }
  function landed(it) {
    it.classList.remove('landed'); void it.offsetWidth; it.classList.add('landed');
    it.addEventListener('animationend', () => it.classList.remove('landed'), { once: true });
  }

  function start(e) {
    const it = s.it, r = it.getBoundingClientRect();
    s.started = true; s.from = it.parentElement; s.fromNext = it.nextElementSibling;
    s.originIndex = itemsIn(s.from).indexOf(it);
    s.offX = s.offX0 = e.clientX - r.left; s.offY = s.offY0 = e.clientY - r.top; s.w0 = r.width; s.h0 = r.height; s.compact = !!it.closest('[data-compact]'); s.vt = 0; s.px = e.clientX; s.zone = s.from; s.idx = s.originIndex;
    const c = it.cloneNode(true);
    c.removeAttribute('tabindex'); c.setAttribute('aria-hidden', 'true'); c.classList.remove('sweep', 'landed'); c.classList.add('lifted');
    if (it.closest('[data-compact]')) c.classList.add('compact');
    Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transformOrigin: `${s.offX}px ${s.offY}px` });
    document.body.appendChild(c); s.clone = c;
    const p = it.cloneNode(true);
    p.removeAttribute('tabindex'); p.setAttribute('aria-hidden', 'true'); p.classList.remove('sweep', 'landed'); p.classList.add('preview');
    p.insertAdjacentHTML('beforeend', '<span class="lands">Lands here</span>'); s.preview = p;
    it.classList.add('ghost');
    for (const z of zones()) {
      const why = o.accept(s.from, z, it), lane = laneOf(z);
      if (why) { lane.classList.add('refused'); const w = lane.querySelector('.why span'); if (w) w.innerHTML = why; }
    }
    document.body.classList.add('dragging'); html.dataset.drag = 'lifted';
    try { o.board.setPointerCapture(e.pointerId); } catch (_) {}
    if (!rm()) requestAnimationFrame(() => s && s.clone && s.clone.classList.add('up'));
    else c.classList.add('up');
    raf = requestAnimationFrame(autoscroll);
  }

  function move(x, y) {
    s.x = x; s.y = y;
    s.clone.style.left = (x - s.offX) + 'px'; s.clone.style.top = (y - s.offY) + 'px';
    if (!rm()) {
      s.vt = Math.max(-2 * T, Math.min(2 * T, s.vt * .6 + (x - s.px) * .15 * T)); s.px = x;
      s.clone.style.setProperty('--tilt', (-T + s.vt).toFixed(2) + 'deg');
      clearTimeout(s.idle); s.idle = setTimeout(() => { if (s && s.clone) { s.vt = 0; s.clone.style.setProperty('--tilt', -T + 'deg'); } }, 140);
    }
    target(x, y);
  }

  function target(x, y) {
    const el = document.elementFromPoint(x, y);
    const lane = el && el.closest('.lane');
    const z = lane && o.board.contains(lane) ? lane.querySelector('[data-zone]') : null;
    const refused = !!z && lane.classList.contains('refused');
    o.board.querySelectorAll('.lane').forEach(l => { l.classList.toggle('lit', l === lane && !refused); l.classList.toggle('over', l === lane && refused); });
    document.body.classList.toggle('nope', refused);
    html.dataset.over = z && !refused ? label(z) : refused ? 'refused' : 'none';
    // over a compact lane (Done, a sprint card) the lifted item takes the shape it will land in
    const compact = z && !refused ? lane.hasAttribute('data-compact') : !!s.it.closest('[data-compact]');
    if (compact !== s.compact) {
      s.compact = compact; s.clone.classList.toggle('compact', compact);
      const sample = z && itemsIn(z, s.it)[0];
      const w = sample ? sample.offsetWidth : z ? z.clientWidth - 4 : s.w0;
      s.offX = Math.round(s.offX0 * Math.min(1, w / s.w0)); s.offY = compact ? Math.min(s.offY0, 22) : s.offY0;
      Object.assign(s.clone.style, { width: w + 'px', height: 'auto', left: (x - s.offX) + 'px', top: (y - s.offY) + 'px', transformOrigin: `${s.offX}px ${s.offY}px` });
    }
    if (!z || refused) return place(null, -1);
    place(z, slot(z, y));
  }

  // The slot is computed as if the preview (or the visible ghost) were absent, so it never oscillates.
  function slot(z, y) {
    const list = itemsIn(z, s.it), g = gapOf(z);
    const yy = y - z.getBoundingClientRect().top + z.scrollTop;
    const hole = s.preview.parentElement === z ? s.preview : (s.it.parentElement === z && !s.it.hidden ? s.it : null);
    const hTop = hole ? hole.offsetTop : Infinity, hH = hole ? hole.offsetHeight + g : 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], top = c.offsetTop - (c.offsetTop > hTop ? hH : 0);
      if (yy < top + c.offsetHeight / 2) return i;
    }
    return list.length;
  }

  function place(z, idx) {
    if (z === s.zone && idx === s.idx) return;
    const home = !z || (z === s.from && idx === s.originIndex);
    const wasIn = s.preview.isConnected;
    s.zone = z; s.idx = idx;
    flip(() => {
      s.preview.remove();
      s.it.hidden = !home && z === s.from;
      if (!home) z.insertBefore(s.preview, itemsIn(z, s.it)[idx] || null);
    });
    if (!home && !wasIn && !rm()) s.preview.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: M.preview, easing: M.ease });
    if (home && z) { s.zone = z; s.idx = s.originIndex; }
  }

  function autoscroll() {
    if (!s || !s.started || html.dataset.drag !== 'lifted') return;
    const sc = o.scroller;
    if (sc && s.x != null) {
      // scrolls only after the pointer rests 240 ms inside an edge band, so passing through it on the way to Done does nothing
      const r = sc.getBoundingClientRect(), inY = s.y > r.top && s.y < r.bottom; let v = 0;
      if (inY && s.x > r.right - 64 && s.x < r.right) v = Math.min(14, (s.x - (r.right - 64)) / 4);
      else if (inY && s.x < r.left + 64 && s.x > r.left) v = -Math.min(14, ((r.left + 64) - s.x) / 4);
      if (!v) s.edge = 0; else if (!s.edge) s.edge = performance.now();
      if (v && performance.now() - s.edge > 240) { const before = sc.scrollLeft; sc.scrollLeft += v; if (sc.scrollLeft !== before) { target(s.x, s.y); o.onScroll && o.onScroll(); } }
    }
    raf = requestAnimationFrame(autoscroll);
  }

  function fly(to, ms, easing, fade, done) {
    const c = s.clone, cs = getComputedStyle(c);
    c.classList.add('flying');
    const from = { left: cs.left, top: cs.top, width: cs.width, height: cs.height, transform: cs.transform, opacity: 1 };
    const end = { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px', transform: 'none', opacity: fade ? 0 : 1 };
    c.animate([from, end], { duration: ms, easing, fill: 'forwards' }).onfinish = done;
  }

  function cleanup() {
    cancelAnimationFrame(raf); clearTimeout(s.idle);
    document.body.classList.remove('dragging', 'nope');
    o.board.querySelectorAll('.lane').forEach(l => l.classList.remove('lit', 'refused', 'over'));
    delete html.dataset.over;
  }

  function drop() {
    const z = s.zone, p = s.preview;
    if (!z || !p.isConnected) return cancel();
    html.dataset.drag = 'settling';
    let to = p.getBoundingClientRect(); const hidden = !to.width;
    if (hidden) { const r = laneOf(z).getBoundingClientRect(); to = { left: r.left, top: r.top + 40, width: r.width, height: 60 }; }
    const st = s;
    const finish = () => {
      p.replaceWith(st.it); st.it.hidden = false; st.it.classList.remove('ghost'); st.clone.remove();
      cleanup(); s = null; html.dataset.drag = 'idle';
      landed(st.it);
      const moved = { it: st.it, from: st.from, next: st.fromNext, to: z };
      if (z !== st.from) { o.onMoved && o.onMoved(st.it, st.from, z); say(moved); }
      else o.onReorder && o.onReorder(st.it, z);
    };
    if (rm()) return finish();
    fly(to, M.settle, M.spring, hidden, finish);
  }

  function cancel() {
    if (!s) return;
    if (!s.started) { s = null; return; }
    html.dataset.drag = 'settling';
    clearTimeout(s.idle);
    flip(() => { s.preview.remove(); s.it.hidden = false; });
    const st = s, r = st.it.getBoundingClientRect();
    const finish = () => { st.it.classList.remove('ghost'); st.clone.remove(); cleanup(); s = null; html.dataset.drag = 'idle'; };
    if (rm()) return finish();
    fly(r, M.back, M.ease, false, finish);
  }

  function say(m, kb) {
    const name = label(m.to);
    toast(`${o.glyph ? o.glyph(m.to) : ''}${keyHtml(m.it)}<span>${o.verb ? o.verb(m.to) : 'moved to'} <b>${name}</b></span>`, () => undo(m));
  }
  function undo(m) {
    if (s) return;
    flip(() => m.from.insertBefore(m.it, m.next && m.next.parentElement === m.from ? m.next : null));
    landed(m.it); o.onMoved && o.onMoved(m.it, m.to, m.from, true);
    toast(`${keyHtml(m.it)}<span>is back in <b>${label(m.from)}</b></span>`);
  }

  // ---- pointer ----
  o.board.addEventListener('pointerdown', e => {
    if (e.button !== 0 || s || html.dataset.drag !== 'idle') return;
    const it = e.target.closest(o.item);
    if (!it || !o.board.contains(it) || e.target.closest('button, input, label')) return;
    s = { it, x0: e.clientX, y0: e.clientY, started: false };
  });
  window.addEventListener('pointermove', e => {
    if (!s || html.dataset.drag === 'settling') return;
    if (!s.started) { if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < 5) return; start(e); }
    move(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', e => {
    if (!s) return;
    if (!s.started) { s = null; return; }
    if (html.dataset.drag !== 'lifted') return;
    swallowClick = true; setTimeout(() => swallowClick = false, 0);
    const inside = e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight;
    if (!inside) return cancel();
    target(e.clientX, e.clientY); drop();
  });
  window.addEventListener('pointercancel', () => s && html.dataset.drag === 'lifted' && cancel());
  window.addEventListener('blur', () => s && html.dataset.drag === 'lifted' && cancel());
  o.board.addEventListener('lostpointercapture', () => s && s.started && html.dataset.drag === 'lifted' && cancel());
  document.addEventListener('click', e => { if (swallowClick) { e.preventDefault(); e.stopPropagation(); swallowClick = false; } }, true);
  document.addEventListener('dragstart', e => { if (o.board.contains(e.target)) e.preventDefault(); });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && s && s.started) { e.preventDefault(); e.stopImmediatePropagation(); swallowClick = true; setTimeout(() => swallowClick = false, 400); cancel(); }
  }, true);

  // ---- keyboard: Alt+Arrow moves the focused item ----
  window.addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || s || !/^Arrow/.test(e.key) || wilco.layers.length) return;
    const it = document.activeElement && document.activeElement.closest && document.activeElement.closest(o.item);
    if (!it || !o.board.contains(it)) return;
    e.preventDefault();
    const from = it.parentElement, list = itemsIn(from), i = list.indexOf(it), next = it.nextElementSibling;
    const order = o.order ? o.order() : zones();
    let to = from, idx;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      idx = i + (e.key === 'ArrowDown' ? 1 : -1);
      if (idx < 0 || idx >= list.length) return;
    } else {
      const k = order.indexOf(from) + (e.key === 'ArrowRight' ? 1 : -1);
      if (k < 0 || k >= order.length) return;
      to = order[k];
      const why = o.accept(from, to, it);
      if (why) { toast(`${keyHtml(it)}<span>can't go to <b>${label(to)}</b>: ${why.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</span>`); return; }
      idx = Math.min(i, itemsIn(to).length);
    }
    flip(() => to.insertBefore(it, itemsIn(to, it)[idx] || null));
    it.focus({ preventScroll: true }); it.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    landed(it);
    if (to !== from) { o.onMoved && o.onMoved(it, from, to); say({ it, from, next, to }); }
    else toast(`${keyHtml(it)}<span>is now number ${idx + 1} in <b>${label(to)}</b></span>`);
  }, true);

  return { cancel, state: () => html.dataset.drag };
}
