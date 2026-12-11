// View layer · motion. Purely cosmetic: every value is already final in State before any animation starts, every
// animation is interruptible and ends by writing the final value, and reduced-motion removes all of it.
const frames = new WeakMap();
export const reduced = () => { const d = document.documentElement.dataset.motion; if (d === 'reduce') return true; if (d === 'full') return false; return matchMedia('(prefers-reduced-motion: reduce)').matches; };

// Rolling digits (odometer): only the characters that differ move, aligned from the right so digit-count changes and a leading minus work.
// No intermediate numbers are ever shown: the text is either the previous exact value or the new exact value; the roll is a transform on
// individual characters. A newer value finishes the running roll immediately and starts from the previous exact target (retarget).
// Stable digit cells: Lufga has proportional digits and no tabular feature, so every digit of an animated amount sits in a fixed-width
// cell (CSS .dc). The width of a number then depends only on its digit count, never on which digits it shows, so rolling never shifts layout.
const DIG = /[0-9]/; const escc = c => (c === '<' ? '&lt;' : c === '&' ? '&amp;' : c);
export const cells = str => [...String(str)].map(c => (DIG.test(c) ? `<span class="dc">${c}</span>` : escc(c))).join('');
export const stabilize = el => { if (el.classList.contains('rolling') || el.querySelector('.dc')) return; el.innerHTML = cells(el.textContent); };
export function rollNumber(el, to, format, { duration = 320 } = {}) {
  const run = frames.get(el); if (run) { run.anims.forEach(a => a.cancel()); frames.delete(el); }
  const from = Number(el.dataset.shown ?? el.dataset.roll ?? to); el.dataset.roll = String(to);
  const a = format(from), b = format(to);
  const finish = () => { el.innerHTML = cells(b); el.dataset.shown = String(to); el.classList.remove('rolling'); frames.delete(el); };
  if (reduced() || from === to || a === b || !el.isConnected || !el.animate) { finish(); return; }
  const A = [...a], B = [...b], n = Math.max(A.length, B.length); const up = to > from; let html = '';
  const esc = escc;
  for (let i = 0; i < n; i++) { const ca = A[A.length - (n - i)] ?? '', cb = B[B.length - (n - i)] ?? ''; html += ca === cb ? (DIG.test(ca) ? `<span class="dc">${ca}</span>` : `<span>${esc(ca)}</span>`) : `<span class="dg${DIG.test(ca) || DIG.test(cb) ? ' dc' : ''}"><span class="o">${esc(ca) || '&#8203;'}</span><span class="n">${esc(cb) || '&#8203;'}</span></span>`; }
  el.innerHTML = html; el.classList.add('rolling'); el.dataset.shown = String(from);
  const anims = []; const ease = 'cubic-bezier(.22,.68,.2,1)'; const y = up ? ['0%', '-100%'] : ['0%', '100%']; const yn = up ? ['100%', '0%'] : ['-100%', '0%'];
  el.querySelectorAll('.dg').forEach(g => { anims.push(g.querySelector('.o').animate([{ transform: `translateY(${y[0]})`, opacity: 1 }, { transform: `translateY(${y[1]})`, opacity: 0 }], { duration, easing: ease, fill: 'forwards' }), g.querySelector('.n').animate([{ transform: `translateY(${yn[0]})`, opacity: 0 }, { transform: `translateY(${yn[1]})`, opacity: 1 }], { duration, easing: ease, fill: 'forwards' })); });
  const state = { anims }; frames.set(el, state);
  Promise.all(anims.map(x => x.finished)).then(() => { if (frames.get(el) === state) finish(); }).catch(() => { /* cancelled by a newer value */ });
}

// Sliding segmented control: one indicator element translates to the active option.
export function placeIndicators(root = document) {
  root.querySelectorAll('.seg').forEach(seg => {
    const ind = seg.querySelector('.seg-ind'); const act = seg.querySelector('[aria-checked="true"]'); if (!ind || !act) return;
    const move = () => { ind.style.width = `${act.offsetWidth}px`; ind.style.transform = `translateX(${act.offsetLeft}px)`; ind.classList.add('on'); };
    if (!ind.classList.contains('on')) { ind.style.transition = 'none'; move(); void ind.offsetWidth; ind.style.transition = ''; } else move();
  });
}

// FLIP for lists: rows keep their position visually when others are inserted; new rows slide/fade in.
export const captureRects = root => { const m = new Map(); root.querySelectorAll('[data-key]').forEach(el => m.set(el.dataset.key, el.getBoundingClientRect())); return m; };
export function flip(root, before, { newCap = 3 } = {}) {
  if (reduced() || !before) return;
  let fresh = 0;
  root.querySelectorAll('[data-key]').forEach(el => {
    const was = before.get(el.dataset.key); const now = el.getBoundingClientRect();
    if (!was) { if (fresh++ < newCap) el.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.98)', background: 'color-mix(in srgb,var(--lime) 40%,transparent)' }, { opacity: 1, transform: 'none', background: 'transparent' }], { duration: 420, easing: 'cubic-bezier(.22,.68,.2,1)' }); return; }
    const dy = was.top - now.top; if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,.68,.2,1)' });
  });
}

// Shared element: the sheet panel grows from the tapped card's rectangle (FLIP on transform + radius).
export function expandFrom(source, panel) {
  if (reduced() || !source || !panel) return;
  const a = source.getBoundingClientRect(); const b = panel.getBoundingClientRect(); if (!b.width) return;
  const sx = a.width / b.width, sy = Math.max(.12, a.height / b.height), dx = a.left - b.left, dy = a.top - b.top;
  panel.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})`, borderRadius: '22px', opacity: .6 }, { transform: 'none', borderRadius: '28px 28px 0 0', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.22,.68,.2,1)' });
}

// Gesture sheet: drag from the handle or from the top of the scroll area; fast flick or >120px dismisses; otherwise springs back.
export function attachSheetGesture(panel, handle, onClose, canClose = () => true, onBlocked = () => {}) {
  let y0 = null, dy = 0, lastY = 0, lastT = 0, v = 0, drag = false, pid = 0;
  const start = e => { if (e.target.closest('input,textarea,select,.grip,[data-nodrag]')) return; if (!handle.contains(e.target) && panel.scrollTop > 0) return; y0 = lastY = e.clientY; lastT = performance.now(); dy = 0; drag = false; pid = e.pointerId; };
  const move = e => { if (y0 === null) return; if (!drag) { if (e.clientY - y0 < 8) return; drag = true; panel.setPointerCapture?.(pid); panel.classList.add('dragging'); } { const raw = Math.max(0, e.clientY - y0); dy = canClose() ? raw : 70 * (1 - Math.exp(-raw / 70)); } const n = performance.now(); v = (e.clientY - lastY) / Math.max(1, n - lastT); lastY = e.clientY; lastT = n; panel.style.transform = `translateY(${dy}px)`; const sc = panel.parentElement.querySelector('.scrim'); if (sc) sc.style.opacity = String(Math.max(0, 1 - dy / 420)); };
  const end = () => { if (y0 === null) return; y0 = null; if (!drag) { dy = 0; v = 0; return; } drag = false; panel.classList.remove('dragging'); const dismiss = (dy > 120 || v > .6) && (canClose() || (onBlocked(), false)); const sc = panel.parentElement.querySelector('.scrim'); if (sc) sc.style.opacity = ''; if (dismiss) { panel.style.transition = `transform ${reduced() ? 0 : 200}ms ease-in`; panel.style.transform = 'translateY(105%)'; setTimeout(() => { panel.style.transition = ''; panel.style.transform = ''; onClose(); }, reduced() ? 0 : 190); } else { panel.style.transition = `transform ${reduced() ? 0 : 320}ms var(--ease-spring)`; panel.style.transform = ''; setTimeout(() => { panel.style.transition = ''; }, 330); } dy = 0; v = 0; };
  panel.addEventListener('pointerdown', start); panel.addEventListener('pointermove', move); panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
}

export function buzz(ms = 8) { if (document.documentElement.dataset.vibration !== 'off' && !reduced()) try { navigator.vibrate && navigator.vibrate(ms); } catch { /* unsupported */ } }

// Scroll-aware header: condenses with blur once the page scrolls.
export function watchScroll(header) { let ticking = false; const f = () => { ticking = false; header.classList.toggle('scrolled', window.scrollY > 24); }; addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(f); } }, { passive: true }); f(); }

// Chart scrub: pointer position selects a column; works with touch drag, mouse hover-drag and keyboard (buttons).
export function attachScrub(root, onIndex) {
  let down = false;
  const idx = e => { const r = root.getBoundingClientRect(); const n = root.children.length; return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); };
  let last = -1; const upd = e => { const i = idx(e); if (i !== last) { last = i; onIndex(i); buzz(6); } };
  root.addEventListener('pointerdown', e => { down = true; root.setPointerCapture?.(e.pointerId); upd(e); });
  root.addEventListener('pointermove', e => { if (down) upd(e); });
  const up = () => { down = false; last = -1; }; root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
}

// Segmented controls survive a full re-render: remember each indicator's last rectangle by control id and slide the new indicator from it.
export const captureSegs = root => { const m = new Map(); root.querySelectorAll('.seg[data-seg]').forEach(seg => { const i = seg.querySelector('.seg-ind'); if (i && i.classList.contains('on')) m.set(seg.dataset.seg, { x: i.style.transform, w: i.style.width }); }); return m; };
export function slideSegs(root, prev) {
  if (!prev || !prev.size || reduced()) return;
  root.querySelectorAll('.seg[data-seg]').forEach(seg => { const o = prev.get(seg.dataset.seg); const ind = seg.querySelector('.seg-ind'); if (!o || !ind) return; const to = { x: ind.style.transform, w: ind.style.width }; if (to.x === o.x && to.w === o.w) return;
    ind.style.transition = 'none'; ind.style.transform = o.x; ind.style.width = o.w; void ind.offsetWidth; ind.style.transition = ''; ind.style.transform = to.x; ind.style.width = to.w; });
}

// Shared-element return: the panel shrinks back into the element it grew from (if that element still exists), else it falls away.
export function collapseTo(source, panel, duration = 260) {
  if (reduced() || !source || !source.isConnected || !panel) return null;
  const a = source.getBoundingClientRect(); const b = panel.getBoundingClientRect(); if (!b.width || !a.width) return null;
  const sx = a.width / b.width, sy = Math.max(.12, a.height / b.height), dx = a.left - b.left, dy = a.top - b.top;
  return panel.animate([{ transform: 'none', borderRadius: '28px 28px 0 0', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})`, borderRadius: '22px', opacity: 0 }], { duration, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
}

// Navigation between full views: native View Transitions when available (shared element via view-transition-name), otherwise a short fade/slide.
// The state change always happens; animation support never gates navigation.
export function transition(change, { name = '', from = null, to = null, dir = 1 } = {}) {
  const run = () => change();
  if (reduced()) { run(); return Promise.resolve('none'); }
  if (typeof document.startViewTransition === 'function') {
    if (from && name) from.style.viewTransitionName = name;
    const t = document.startViewTransition(() => { if (from && name) from.style.viewTransitionName = ''; run(); const dest = typeof to === 'function' ? to() : to; if (dest && name) dest.style.viewTransitionName = name; });
    return t.finished.catch(() => {}).then(() => { const d = typeof to === 'function' ? to() : to; if (d) d.style.viewTransitionName = ''; return 'vt'; });
  }
  const v = document.getElementById('view'); run(); v?.animate?.([{ opacity: .0, transform: `translateX(${14 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.22,.68,.2,1)' }); return Promise.resolve('fallback');
}
