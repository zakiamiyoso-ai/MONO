// View layer · application shell. Owns presentation state only (tabs, filters, sheets, drafts, theme). Financial state is read
// through selectors and changed only by dispatching State commands. This file never touches storage keys, queues or snapshots.
import { createWorld } from '#mono-world';
import * as sel from '../state/selectors.js';
import { esc, icon, rp, setCatalog } from './dom.js';
import * as scr from './screens.js';
import * as sh from './sheets.js';
import { newDraft, draftFromTx, toDraftPayload, formHtml, digits, group, groupType, smartHtml, smartFor } from './form.js';
import { rollNumber, stabilize, placeIndicators, captureRects, flip, expandFrom, attachSheetGesture, buzz, watchScroll, attachScrub, reduced, captureSegs, slideSegs, collapseTo, transition } from './motion.js';
import { monthly, updateDaily } from './charts.js';
import * as ins from './insights.js';
import { shiftPeriod } from '../shared/period.js';
import { setCovers } from './covers.js';
import { buildXlsx } from './xlsx.js';
import { suggestNotes } from '../shared/series.js';
import { periodLabel } from './labels.js';
const periodOfDate = sel.currentPeriodOf;

const stats = { vt: 0, renders: 0 };
const world = createWorld({ persist: !/[?&]ephemeral/.test(location.search) });
const { app, cmd, backend, clock } = world;
const $ = s => document.querySelector(s);
const root = document.documentElement;
const pref = (k, d) => { try { return (__MONO_GAS_DEV__ ? world.storage.get('ui:' + k) : world.readPresentation(k)) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { if (__MONO_GAS_DEV__) world.storage.set('ui:' + k, v); else world.writePresentation(k, v); } catch { /* optional */ } };

const ui = { tab: 'home', period: null, fType: '', fAccount: '', query: '', fCat: '', fCtx: '', fProj: '', imode: 'expense', iview: 'overview', dayIdx: null, catFilter: 'highest', calSel: null, pages: [], pendingScroll: null, chartEnd: null, chartCat: '', chartIdx: null,
  theme: pref('theme', 'system'), motion: pref('motion', 'system'), privacy: pref('privacy', '0') === '1', sheets: [], toast: null };
const applyFlags = () => {
  root.dataset.motion = ui.motion; root.dataset.privacy = ui.privacy ? 'on' : 'off';
  root.dataset.vibration = (app.S.prefs && app.S.prefs.vibration === false) ? 'off' : 'on';
  const dark = ui.theme === 'dark' || (ui.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1311' : '#f1f4ea');
};
applyFlags();

// ---------- derived context for renderers ----------
function context() {
  const st = app.get(); const proj = st.proj;
  if (!proj) return { st, ready: false };
  const today = clock.today(); const live = { ...proj.live, today }; const rows = live.transactions;
  const currentPeriod = periodOfDate(today); const periodOpts = sel.periodOptions(live, rows);
  const maxPeriod = currentPeriod;
  if (!ui.period || ui.period > maxPeriod) ui.period = currentPeriod;
  if (!ui.chartEnd) ui.chartEnd = currentPeriod;
  const s = st.summary; const home = sel.home(live, rows, currentPeriod, today);
  const rowsSummary = (() => { const h = sel.home(live, rows, ui.period, today); return { income: h.income, expense: h.expense, net: h.income - h.expense }; })();
  const prefs = st.prefs || {}; setCatalog(live.categories, prefs.catStyle); setCovers(prefs.covers);
  return { st, ready: true, dev: __MONO_GAS_DEV__, now: clock.now(), state: st, live, rows, today, currentPeriod, periodOpts, maxPeriod, home, rowsSummary, ops: st.ops, ui, layout: scr.layoutFrom(prefs), periodOfDate };
}

// ---------- rendering ----------
const view = $('#view'); const sheetsHost = $('#sheets'); const hdr = $('#header'); const syncHost = $('#syncHost');
let renderQueued = false; let lastFlip = null;
const SCREEN = { home: scr.home, activity: scr.activity, insights: scr.insights, wealth: scr.wealth };
function render() {
  renderQueued = false; stats.renders++;
  if (interacting) { renderPending = true; return; }       // never replace the DOM under a finger (scrub, drag, sheet gesture)
  const ctx = context();
  if (!ctx.ready) {
    view.innerHTML = scr.bootScreen(ctx.st.boot, ctx.st.summary); $('#tabbar').hidden = true; $('#fab').hidden = true; syncHost.innerHTML = ''; return;
  }
  $('#tabbar').hidden = false; $('#fab').hidden = false;
  const focus = document.activeElement && view.contains(document.activeElement) && document.activeElement.id ? { id: document.activeElement.id, s: document.activeElement.selectionStart, e: document.activeElement.selectionEnd } : null;
  const scroll = ui.pendingScroll != null ? ui.pendingScroll : window.scrollY; ui.pendingScroll = null; const before = captureRects(view); const segs = captureSegs(view);
  const page = ui.pages.at(-1); const barsBefore = measureBars();
  view.innerHTML = page ? ins.catPage(ctx, page) : SCREEN[ui.tab](ctx);
  view.dataset.screen = page ? 'page' : ui.tab;
  document.querySelectorAll('#tabbar [data-tab]').forEach(b => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
  { const h = scr.syncChip(ctx.state.summary, clock.now(), ctx.state.checkpoint.value?.verifiedAt084); syncHost.innerHTML = h; syncHost.dataset.h = h; }
  placeIndicators(view); slideSegs(view, segs); placeDock();
  view.querySelectorAll('[data-roll]').forEach(el => { const to = Number(el.dataset.roll); const prev = prevRoll.get(rollKey(el)); if (prev !== undefined && prev !== to) { el.textContent = rp(prev); el.dataset.shown = String(prev); rollNumber(el, to, rp); } prevRoll.set(rollKey(el), to); });
  view.querySelectorAll('[data-roll]').forEach(stabilize); tweenBars(barsBefore);
  flip(view, before);
  if (window.scrollY !== scroll) window.scrollTo(0, scroll);
  if (focus) { const el = document.getElementById(focus.id); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.s, focus.e); } catch { /* not text */ } } }
  document.documentElement.style.setProperty('--hdr-h', hdr.offsetHeight + 'px'); bindScrub(); initDaily(ctx);
  renderSheets(ctx);
  document.title = (ctx.state.summary.unresolved ? `(${ctx.state.summary.unresolved}) ` : '') + (__MONO_GAS_DEV__ ? 'MONO 1.0 DEV' : 'MONO 1.0');
}
let interacting = false; let renderPending = false; let interactTimer = 0;
const renderNow = () => { renderQueued = false; renderPending = false; render(); };
const endInteract = () => { clearTimeout(interactTimer); if (!interacting) return; interacting = false; if (renderPending) { renderPending = false; schedule(); } };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.dchart,.monthly,.jchart,.donut,.cust .grip,.cal-grid,.sheet-panel')) return; interacting = true; clearTimeout(interactTimer); interactTimer = setTimeout(endInteract, 8000); }, true);
document.addEventListener('pointerup', endInteract, true); document.addEventListener('pointercancel', endInteract, true);
const prevRoll = new Map(); const rollKey = el => `${ui.tab}:${el.closest('[data-widget]')?.dataset.widget || ''}:${el.className}:${el.textContent.length ? el.getAttribute('aria-label') || el.parentElement?.className || '' : ''}`;
const schedule = () => { if (!renderQueued) { renderQueued = true; requestAnimationFrame(render); } };
app.subscribe(schedule);
function placeDock() {
  const ind = document.querySelector('#tabbar .ind'); const cur = document.querySelector('#tabbar [aria-current="page"]'); if (!ind || !cur) return;
  ind.style.width = cur.offsetWidth + 'px'; ind.style.transform = `translateX(${cur.offsetLeft}px)`; ind.classList.add('on');
}
addEventListener('resize', () => placeDock());
// Keyboard: lift sheets by the visual-viewport inset so fields and Save stay reachable (verified only by simulation; needs a real iPhone).
if (window.visualViewport) { const kb = () => { const v = window.visualViewport; document.documentElement.style.setProperty('--kb', Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)) + 'px'); }; visualViewport.addEventListener('resize', kb); visualViewport.addEventListener('scroll', kb); }
// Category Detail: the selected bar drives the amount, budget line, subcategories and transactions; updated in place so a finger scrub keeps its pointer capture.
function setPagePeriod(k) {
  const pg = ui.pages.at(-1); if (!pg) return; const ctx = context(); const mm = String(k + 1).padStart(2, '0'); const p = `${pg.year}-${mm}`;
  if (pg.period === p) return; pg.period = p; pg.all = false; updatePage(ctx, pg);
}
function updatePage(ctx, pg) {
  const series = ins.catPageSeries(ctx, pg); const i = ins.catPageIndex(ctx, pg); const m = $('#monthlyPlot .monthly'); if (!m) return;
  [...m.children].forEach((c, k) => { c.classList.toggle('active', k === i); c.setAttribute('aria-pressed', String(k === i)); });
  const top = $('#catTop'); const amt = top.querySelector('.big-amt'); const prev = Number(amt?.dataset.roll ?? 0);
  top.innerHTML = ins.catTop(ctx, pg, series); const na = top.querySelector('.big-amt'); const to = Number(na.dataset.roll);
  if (prev !== to) { na.textContent = rp(prev); na.dataset.shown = String(prev); rollNumber(na, to, rp); } else stabilize(na);
  $('#catDyn').innerHTML = ins.catDyn(ctx, pg, series);
}
function bindScrub() {
  const m = $('#monthlyPlot .monthly'); if (!m || scrubbed.has(m)) return; scrubbed.add(m);
  attachScrub(m, k => setPagePeriod(k));
  m.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; const i = [...m.children].findIndex(c => c.classList.contains('active')); const k = Math.max(0, Math.min(11, i + (e.key === 'ArrowRight' ? 1 : -1))); e.preventDefault(); setPagePeriod(k); m.children[k]?.focus(); });
}
// Daily chart: pointer scrub + keyboard; the crosshair, dot, floating values and readout update in place.
function initDaily(ctx) {
  const el = $('#dchart'); if (!el || ui.pages.length) return; const s = ins.seriesFor(ctx); const idx = ins.clampDay(s, ui.dayIdx); updateDaily(el, s, idx);
  const set = i => { const k = ins.clampDay(s, i); if (k === ui.dayIdx) return; ui.dayIdx = k; updateDaily(el, s, k); const r = $('#dayReadout'); if (r) r.innerHTML = ins.dayReadout(s, k); buzz(5); };
  const at = e => { const r = el.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 320; return Math.round(((x - 12) / 296) * (s.days - 1)); };
  let down = false; el.onpointerdown = e => { down = true; el.setPointerCapture?.(e.pointerId); set(at(e)); }; el.onpointermove = e => { if (down) set(at(e)); }; el.onpointerup = el.onpointercancel = () => { down = false; };
  el.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -9999, End: 9999 }[e.key]; if (d) { e.preventDefault(); set((ui.dayIdx ?? ins.defaultDay(s)) + d); } };
  if (ui.chartAnim) { ui.chartAnim = false; if (!reduced()) { const ln = el.querySelector('.dc-cur-line'); if (ln && ln.getTotalLength) { const L = ln.getTotalLength(); ln.animate([{ strokeDasharray: L, strokeDashoffset: L }, { strokeDasharray: L, strokeDashoffset: 0 }], { duration: 520, easing: 'cubic-bezier(.22,.68,.2,1)' }); el.querySelector('path[fill^="url"]')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 160, fill: 'backwards' }); } } }
}
const scrubbed = new WeakSet();

// ---- Monthly bars: values interpolate between two states instead of snapping. Heights are measured from the live DOM, so a tween that is
// interrupted by a newer render starts from where the bar visually is, not from the previous final value. The entrance (bars rising,
// lightly staggered) plays only when a category page opens; filter, sync and period changes never replay it.
const pctOf = (el, plot, prop) => (el && plot.clientHeight ? (prop === 'h' ? el.offsetHeight : plot.clientHeight - el.offsetTop - el.offsetHeight) / plot.clientHeight * 100 : 0);
function measureBars() {
  const m = $('#monthlyPlot .monthly'); if (!m) return null;
  return [...m.children].map(c => { const plot = c.querySelector('.plot'); const base = c.querySelector('.base'), ob = c.querySelector('.overbar'), bm = c.querySelector('.budget-mark'); return plot ? { base: pctOf(base, plot, 'h'), ov: pctOf(ob, plot, 'h'), ovb: pctOf(ob, plot, 'b'), bm: bm ? pctOf(bm, plot, 'b') : null } : null; });
}
function tweenBars(before) {
  const enter = ui.barEnter; ui.barEnter = false; const m = $('#monthlyPlot .monthly'); if (!m || reduced()) return;
  const cols = [...m.children]; const prev = enter ? cols.map(() => ({ base: 0, ov: 0, ovb: 0, bm: null })) : before; if (!prev || prev.length !== cols.length) return;
  const opt = i => ({ duration: 420, delay: enter ? i * 16 : 0, easing: 'cubic-bezier(.22,.68,.2,1)', fill: 'backwards' }); const near = (a, b) => Math.abs(a - b) < .4;
  cols.forEach((c, i) => { const a = prev[i]; if (!a) return; const plot = c.querySelector('.plot'); const base = c.querySelector('.base'), ob = c.querySelector('.overbar'), bm = c.querySelector('.budget-mark');
    if (base) { const b = pctOf(base, plot, 'h'); if (!near(a.base, b)) base.animate([{ height: a.base + '%' }, { height: b + '%' }], opt(i)); }
    if (ob) { const h = pctOf(ob, plot, 'h'), bt = pctOf(ob, plot, 'b'); if (!near(a.ov, h) || !near(a.ovb, bt)) ob.animate([{ bottom: a.ovb + '%', height: a.ov + '%' }, { bottom: bt + '%', height: h + '%' }], opt(i)); }
    if (bm && a.bm != null) { const b = pctOf(bm, plot, 'b'); if (!near(a.bm, b)) bm.animate([{ bottom: a.bm + '%' }, { bottom: b + '%' }], opt(i)); } });
}

// ---- Donut: drag across the ring (or arrow keys, or hover/focus on a legend row) to inspect a category. Ring segments change stroke width and
// opacity through CSS transitions; the centre shows the category name and its amount, rolled. Tapping the selected segment again clears it.
function donutSelect(d, i) {
  const segs = JSON.parse(d.dataset.segs || '[]'); const name = d.querySelector('.d-name'), amt = d.querySelector('.d-amt'); const wrap = d.closest('.donut-wrap');
  d.querySelectorAll('.dseg').forEach(c => c.classList.toggle('sel', Number(c.dataset.i) === i)); wrap?.querySelectorAll('.legend-row').forEach(r => r.classList.toggle('sel', Number(r.dataset.i) === i));
  if (i == null || !segs[i]) { delete d.dataset.sel; name.textContent = 'Total spent'; rollNumber(amt, Number(d.dataset.total), rp); return; }
  d.dataset.sel = String(i); name.textContent = `${segs[i].n} · ${segs[i].p}%`; rollNumber(amt, segs[i].a, rp);
}
function donutAt(d, e) {
  const r = d.getBoundingClientRect(); const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const rad = Math.hypot(dx, dy) / (r.width / 2); if (rad < .5 || rad > 1.08) return null;
  const pct = ((Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 100; let acc = 0; const segs = JSON.parse(d.dataset.segs || '[]');
  for (let i = 0; i < segs.length; i++) { acc += segs[i].c; if (pct <= acc) return i; } return segs.length ? segs.length - 1 : null;
}
let donutDrag = null;
document.addEventListener('pointerdown', e => { const d = e.target.closest('.donut'); if (!d) return; const i = donutAt(d, e); donutDrag = { d, was: d.dataset.sel != null ? Number(d.dataset.sel) : null, moved: false, i }; d.setPointerCapture?.(e.pointerId); if (i != null && i !== donutDrag.was) donutSelect(d, i); });
document.addEventListener('pointermove', e => { if (!donutDrag) return; const i = donutAt(donutDrag.d, e); if (i == null || i === donutDrag.i) return; donutDrag.moved = true; donutDrag.i = i; donutSelect(donutDrag.d, i); buzz(4); });
const donutEnd = () => { if (!donutDrag) return; const { d, was, moved, i } = donutDrag; donutDrag = null; if (!moved && i != null && i === was) donutSelect(d, null); };
document.addEventListener('pointerup', donutEnd); document.addEventListener('pointercancel', donutEnd);
document.addEventListener('keydown', e => { const d = e.target.closest?.('.donut'); if (!d) return; const n = JSON.parse(d.dataset.segs || '[]').length; const cur = d.dataset.sel != null ? Number(d.dataset.sel) : null;
  if (e.key === 'Escape') { donutSelect(d, null); return; } const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step || !n) return; e.preventDefault(); donutSelect(d, cur == null ? (step > 0 ? 0 : n - 1) : (cur + step + n) % n); });
const legendPreview = (e, on) => { const r = e.target.closest?.('.legend-row'); const d = r?.closest('.donut-wrap')?.querySelector('.donut'); if (!d || r.disabled) return; if (e.type === 'mouseover' && e.pointerType === 'touch') return; donutSelect(d, on ? Number(r.dataset.i) : null); };
document.addEventListener('mouseover', e => legendPreview(e, true)); document.addEventListener('mouseout', e => legendPreview(e, false)); document.addEventListener('focusin', e => legendPreview(e, true)); document.addEventListener('focusout', e => legendPreview(e, false));


// ---------- sheets ----------
const INPUT_SHEETS = new Set(['manage', 'catstyle', 'form', 'budget', 'val', 'start', 'wallet', 'rename', 'pocketedit', 'plan', 'pb']);
let formDraft = null; let sheetSeq = 0;
const sheetHtml = (s, ctx) => {
  switch (s.kind) {
    case 'form': return formHtml(formDraft, ctx);
    case 'tx': return sh.txDetail(ctx, s.id);
    case 'avail': return sh.availBreakdown(ctx);
    case 'detail': return sh.periodDetail(ctx, s.id);
    case 'wallet-d': return sh.walletDetail(ctx, s.id, s.limit || 12);
    case 'cat': return sh.categoryDetail(ctx, s.id);
    case 'budget': return sh.budgetForm(ctx, s.id);
    case 'invest': return sh.investDetail(ctx, s.id);
    case 'pocket': return sh.pocketDetail(ctx, s.id);
    case 'project': return sh.projectDetail(ctx, s.id);
    case 'sync': return sh.syncCenter(ctx, clock.now());
    case 'settings': return sh.settings(ctx);
    case 'customize': return sh.customize(ctx);
    case 'diag': return sh.diagnostics(ctx, diagRows());
    case 'setup': return sh.setupInfo();
    case 'lab': return __MONO_GAS_DEV__ ? '' : sh.lab(ctx, world, clock.now());
    case 'manage': return sh.manage(ctx);
    case 'catstyle': return sh.catStyle(ctx, s.id);
    case 'wallet': return sh.walletForm();
    case 'start': return sh.startingForm(ctx, s.id);
    case 'rename': return sh.renameForm(ctx, s.id);
    case 'pocketedit': return sh.pocketEditForm(ctx, s.id);
    case 'plan': return sh.planForm(s.props);
    case 'pb': return sh.projectBudgetForm(ctx, s.id);
    case 'val': return sh.investDetail(ctx, s.id);
    case 'period': return `<div class="sheet-head"><span class="eyebrow" id="sheetTitle">Choose period</span><button class="circle" type="button" data-act="close" aria-label="Close">${icon('x')}</button></div><div class="period-grid">${ctx.periodOpts.map(p => `<button type="button" class="chip" role="radio" aria-checked="${p === ui.period}" data-act="period-set" data-p="${p}">${esc(periodLabel(p, true))}</button>`).join('')}</div>`;
    default: return '';
  }
};
const diagRows = () => { const st = world.storage; return st.suffixes('').map(k => [k, world.backing.getItem(st.prefix + k)]); };
function renderSheets(ctx) {
  const has = ui.sheets.length > 0;
  root.classList.toggle('sheet-open', has); $('#app').toggleAttribute('inert', has);
  const top = ui.sheets[ui.sheets.length - 1];
  const existing = new Map([...sheetsHost.querySelectorAll('.sheet')].map(e => [e.dataset.sid, e]));
  for (const [sid, el] of existing) if (!ui.sheets.some(s => String(s.sid) === sid) && !el.dataset.closing) el.remove();
  for (const s of ui.sheets) {
    let el = existing.get(String(s.sid));
    if (!el) { el = createSheet(s, ctx); continue; }
    if (s !== top) continue;
    if (INPUT_SHEETS.has(s.kind) && !s.dirty) continue;      // inputs are never replaced under the user's fingers
    if (INPUT_SHEETS.has(s.kind)) continue;
    const panel = el.querySelector('.sheet-panel'); const html = sheetHtml(s, ctx);
    if (panel.dataset.h !== html) { const st = panel.scrollTop; const f = document.activeElement?.id; panel.querySelector('.sheet-body').innerHTML = html; panel.dataset.h = html; panel.scrollTop = st; placeIndicators(panel); if (f) document.getElementById(f)?.focus({ preventScroll: true }); }
  }
}
function createSheet(s, ctx, source) {
  const el = document.createElement('div'); el.className = 'sheet'; el.dataset.sid = s.sid; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'sheetTitle');
  const html = sheetHtml(s, ctx);
  el.innerHTML = `<div class="scrim" data-act="close"></div><div class="sheet-panel" tabindex="-1"><div class="grab" aria-hidden="true"></div><div class="sheet-body">${html}</div></div>`;
  const panel = el.querySelector('.sheet-panel'); panel.dataset.h = html;
  sheetsHost.appendChild(el); placeIndicators(el);
  attachSheetGesture(panel, el.querySelector('.grab'), () => closeSheet(s.sid, true), () => !(s.kind === 'form' && draftDirty()), () => showDiscard(el));
  if (!reduced()) { if (s.origin) expandFrom(s.origin, panel); else if (s.reveal) circularReveal(panel, s.reveal); else panel.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.22,.68,.2,1)' }); el.querySelector('.scrim').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }); }
  if (s.kind === 'project') panel.addEventListener('scroll', () => panel.querySelector('.trip-bar')?.classList.toggle('on', panel.scrollTop > 150), { passive: true });
  s.opener = document.activeElement; panel.focus({ preventScroll: true });
  return el;
}
function circularReveal(panel, pt) {
  const r = Math.hypot(innerWidth, innerHeight); const x = pt.x, y = pt.y;
  panel.animate([{ clipPath: `circle(0px at ${x}px ${y - (innerHeight - panel.offsetHeight)}px)` }, { clipPath: `circle(${r}px at ${x}px ${y - (innerHeight - panel.offsetHeight)}px)` }], { duration: 420, easing: 'cubic-bezier(.22,.68,.2,1)' });
}
function openSheet(kind, props = {}, trigger) {
  if (__MONO_GAS_DEV__ && ['start', 'wallet', 'rename', 'pocketedit', 'plan', 'pb', 'manage'].includes(kind)) {
    toast('This workflow remains disabled in the isolated DEV build.', 'warn'); return;
  }
  const rect = trigger && trigger.getBoundingClientRect ? trigger.getBoundingClientRect() : null;
  const s = { sid: ++sheetSeq, kind, ...props };
  if (trigger && trigger.dataset?.reveal === 'fab' && rect) s.reveal = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  else if (trigger && trigger.matches?.('.wallet,.row-btn,.trip,.cat-row,.tx,[data-act=avail],[data-act=detail],[data-act=invest],[data-act=pocket],[data-act=project],[data-act=wallet],[data-act=tx]') && rect) s.origin = trigger;
  if (['tx', 'wallet-d', 'cat', 'catstyle', 'invest', 'pocket', 'project', 'avail', 'detail', 'sync', 'settings', 'diag', 'lab', 'customize'].includes(kind) && ui.sheets.length && ui.sheets.at(-1).kind === kind) return;
  ui.sheets.push(s); renderSheets(context()); return s;
}
// A form with typed input is never dismissed silently: swipe, scrim, Escape and Close ask first. Saving, or choosing Discard, closes it.
const draftDirty = () => { const d = formDraft; if (!d || d.busy) return false; if (d.mode === 'edit') return !!d.edited; return !!(digits(d.amountText) || d.foreignText || d.name || d.category || d.contexts.length || d.edited); };
function showDiscard(el) {
  const panel = el?.querySelector('.sheet-panel'); if (!panel || panel.querySelector('.discard')) return;
  const bar = document.createElement('div'); bar.className = 'discard'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', 'Discard this entry?');
  bar.innerHTML = '<span>Discard this entry? Nothing has been saved yet.</span><div class="btn-row"><button class="ghost" type="button" data-act="discard-keep">Keep editing</button><button class="danger" type="button" data-act="discard-yes">Discard</button></div>';
  panel.appendChild(bar); if (!reduced()) bar.animate([{ transform: 'translateY(12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.22,.68,.2,1)' }); bar.querySelector('[data-act=discard-keep]').focus();
}
function closeSheet(sid, fromGesture, force) {
  const i = ui.sheets.findIndex(s => s.sid === sid); if (i < 0) return;
  if (!force && ui.sheets[i].kind === 'form' && draftDirty()) { showDiscard(sheetsHost.querySelector(`[data-sid="${sid}"]`)); return false; }
  const s = ui.sheets[i]; ui.sheets.splice(i, 1);
  const el = sheetsHost.querySelector(`[data-sid="${sid}"]`);
  if (s.kind === 'form') formDraft = null;
  const done = () => { el?.remove(); root.classList.toggle('sheet-open', ui.sheets.length > 0); $('#app').toggleAttribute('inert', ui.sheets.length > 0); try { (s.opener && s.opener.isConnected ? s.opener : $('#fab')).focus({ preventScroll: true }); } catch { /* ok */ } };
  if (el && !reduced() && !fromGesture) { el.dataset.closing = '1'; const p = el.querySelector('.sheet-panel'); const a = collapseTo(s.origin, p, 260) || p.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 220, easing: 'ease-in' }); el.querySelector('.scrim').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }); a.onfinish = done; setTimeout(done, 300); } else done();
}
const closeTop = () => { const s = ui.sheets.at(-1); if (s) closeSheet(s.sid); };
function rerenderTop() { const s = ui.sheets.at(-1); if (!s) return; const el = sheetsHost.querySelector(`[data-sid="${s.sid}"]`); if (!el) return; const ctx = context(); const f = document.activeElement; const id = f?.id; const st = f?.selectionStart, en = f?.selectionEnd; const panel = el.querySelector('.sheet-panel'); const sc = panel.scrollTop; const labelOf = n => (n.querySelector('label,.eyebrow')?.textContent || '').trim(); const had = new Set([...panel.querySelectorAll('#formFields > .field')].map(labelOf)); const html = sheetHtml(s, ctx); el.querySelector('.sheet-body').innerHTML = html;
  // contextual transition: only fields that newly appear animate; unchanged fields are untouched
  if (had.size && !reduced()) panel.querySelectorAll('#formFields > .field').forEach(n => { if (!had.has(labelOf(n))) n.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.22,.68,.2,1)' }); });
   panel.dataset.h = html; panel.scrollTop = sc; placeIndicators(el); if (id) { const n = document.getElementById(id); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(st, en); } catch { /* */ } } } }

function toast(text, tone = 'ok') {
  const t = $('#toast'); t.textContent = text; t.className = `toast show st-${tone}`; clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = 'toast'; }, 3800);
}

// ---------- transaction form ----------
function openForm(preset = {}, trigger) {
  const ctx = context(); if (!ctx.ready) return;
  formDraft = preset.draft || newDraft(ctx.live, ctx.today, preset);
  if (preset.type) formDraft.type = preset.type;
  for (const k of ['to', 'pocket', 'investment', 'project', 'bill']) if (preset[k]) formDraft[k] = preset[k];
  if (preset.account) formDraft.account = preset.account;
  const s = openSheet('form', {}, trigger); return s;
}
async function submitForm(andAnother) {
  const d = formDraft; if (!d || d.busy) return; const ctx = context();
  d.busy = true; const payload = toDraftPayload(d, ctx.live);
  let r;
  if (d.mode === 'edit') {
    const base = (__MONO_GAS_DEV__ ? ctx.rows : ctx.state.checkpoint.value.live.transactions).find(x => x.id === d.id);
    if (!base) { d.busy = false; toast('The original transaction is no longer available. Your draft was kept.', 'warn'); return; }
    const ordChanged = ['date', 'idr', 'account', 'to', 'pocket', 'investment', 'bill', 'project'].some(k => String(payload[k] ?? '') !== String(base[k] ?? ''));
    const metaChanged = payload.name !== base.name || payload.category !== base.category || JSON.stringify([...payload.contexts].sort()) !== JSON.stringify([...(base.contexts || [])].sort());
    if (ordChanged && metaChanged) r = { ok: false, reason: 'split-edit', message: 'Amount, date or account changes are saved separately from notes, category and tags. Save one, let it confirm, then change the other. Nothing was lost.' };
    else if (ordChanged) r = await cmd.editTransaction(d.id, payload); else if (metaChanged) r = await cmd.editMeta(d.id, { name: payload.name, category: payload.category, contexts: payload.contexts }); else r = { ok: true, route: 'none' };
  } else r = await cmd.createTransaction(payload);
  d.busy = false;
  if (formDraft !== d) { schedule(); return; }
  if (!r.ok) { d.errors = r.errors || {}; if (r.message) toast(r.message, 'warn'); else if (r.reason === 'validation') toast('Check the highlighted fields', 'warn'); rerenderTop(); focusFirstError(); return; }
  buzz(10);
  const direct = r.route !== 'queue' && r.route !== 'none';
  if (andAnother && d.mode === 'new') {
    // Save & add another keeps what usually repeats (type, account, date, context tags, project) and clears what identifies the next entry (amount, notes, category).
    const keep = { type: d.type, account: d.account, date: d.date };
    formDraft = newDraft(ctx.live, ctx.today, keep); formDraft.type = d.type; formDraft.date = d.date; formDraft.account = d.account; formDraft.contexts = [...d.contexts]; formDraft.project = d.project; formDraft.fx = d.fx; formDraft.touched = { account: true };
    toast(direct ? 'Request sent. Add the next one' : 'Saved on this device. Add the next one', 'ok'); rerenderTop(); $('#fAmt')?.focus(); schedule(); maybeAutoSync();
    { const head = document.querySelector('.sheet:last-child .sheet-head'); if (head) { const t = document.createElement('span'); t.className = 'saved-tick'; t.setAttribute('role', 'status'); t.textContent = direct ? '✓ Sent' : '✓ Saved on this device'; head.insertBefore(t, head.lastElementChild); setTimeout(() => t.remove(), 1600); } }
    return;
  }
  const s = ui.sheets.find(x => x.kind === 'form'); if (s) closeSheet(s.sid, false, true);
  toast(r.route === 'none' ? 'Nothing changed' : direct ? (r.state === 'committed' ? r.message : 'Request recorded as pending') : 'Saved on this device. Not in Sheets yet', 'ok');
  maybeAutoSync();
}
function focusFirstError() { const el = document.querySelector('.sheet .has-err input, .sheet .has-err button'); el?.focus(); }
const maybeAutoSync = () => { if ((app.S.prefs?.syncMode || 'manual') === 'interval') { /* interval mode syncs on its timer */ } };

// ---------- actions (event delegation) ----------
const find = id => context().ops.find(o => o.id === id);
const result = (r, ok = 'Done') => { if (!r) return; if (r.ok === false) toast(r.message || ({ deadline: 'No answer yet. Nothing was cancelled; outcome marked uncertain.', 'already-running': 'A request is already running.', busy: 'Sheets is busy. Nothing was changed.', transport: 'Could not reach Sheets. Nothing was changed.', 'in-flight': 'It is being sent right now.', 'storage': 'Could not use device storage.', 'uncertain-noncreate': 'No safe cancel for this change.' })[r.reason] || `Not done (${r.reason || 'unknown'})`, 'warn'); else toast(r.note || ok, r.state === 'not-observed' ? 'warn' : 'ok'); };
function pushPage(b) {
  const ctx = context(); closeAll(); const base = ui.tab === 'home' ? ctx.currentPeriod : ui.period; const mode = b.dataset.mode || 'expense';
  const prev = ui.pages.at(-1); const period = prev && prev.mode === mode ? prev.period : base;
  const entry = { kind: 'cat', id: b.dataset.id, mode, period, year: Number(period.slice(0, 4)), all: false, ret: window.scrollY };
  transition(() => { ui.pages.push(entry); ui.barEnter = true; ui.pendingScroll = 0; renderNow(); stats.vt++; }, { name: 'cat-hero', from: b.querySelector('.tx-icon') || b, to: () => view.querySelector('.cat-head .tx-icon'), dir: 1 });
}
const actions = {
  close: () => closeTop(),
  'export-xlsx': () => {
    const ctx = context(); const live = ctx.live; const name = id => live.categories.find(c => c.id === id)?.name || ''; const acc = id => live.wallets.find(w => w.id === id)?.name || '';
    const rows = [['Date', 'Type', 'Notes', 'Amount (IDR)', 'Account', 'To', 'Category', 'Contexts', 'Project', 'Foreign currency', 'Foreign amount', 'Rate', 'Status', 'Local only (not yet in Sheets)']];
    for (const r of [...ctx.rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))) rows.push([r.date, r.type, r.name || '', Number(r.idr) || 0, acc(r.account), acc(r.to), name(r.category), (r.contexts || []).map(c => live.contexts.find(x => x.id === c)?.name || c).join(', '), live.projects.find(p => p.id === r.project)?.name || '', r.foreign?.currency || '', r.foreign ? Number(r.foreign.amount) : '', r.foreign ? Number(r.foreign.fx) : '', r.status || 'ACTIVE', r._pending ? 'Yes' : 'No']);
    const bal = sel.walletList(live, ctx.rows);
    const wallets = [['Account', 'Brand', 'Type', 'Balance (IDR)'], ...bal.map(w => [w.name, w.brand, w.liability ? 'Credit card (amount owed)' : 'Account', w.balance])];
    const cats = [['Category', 'Parent', 'Type', 'Archived'], ...live.categories.map(c => [c.name, name(c.parent), c.type, c.archived ? 'Yes' : 'No'])];
    const bytes = buildXlsx([{ name: 'Transactions', rows }, { name: 'Accounts', rows: wallets }, { name: 'Categories', rows: cats }]);
    download(`MONO-${__MONO_GAS_DEV__ ? 'DEV' : 'synthetic'}-export-${ctx.today}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast(__MONO_GAS_DEV__ ? 'DEV workbook exported from the latest verified Sheets view' : 'Workbook exported (synthetic data, includes local-only rows)', 'ok');
  },
  'invest-val': b => { openSheet('invest', { id: b.dataset.id }, b); setTimeout(() => { const f = document.getElementById('vVal'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); } }, 380); },
  'cover-pick': b => { const cv = { ...(app.S.prefs?.covers || {}) }; cv[b.dataset.id] = b.dataset.c; cmd.setPref({ covers: cv }); },
  'cat-style': b => openSheet('catstyle', { id: b.dataset.id }, b),
  'cs-color': b => { const st = { ...(app.S.prefs?.catStyle || {}) }; st[b.dataset.id] = { ...(st[b.dataset.id] || {}), color: b.dataset.c }; cmd.setPref({ catStyle: st }); setTimeout(rerenderTop, 0); },
  'cs-icon': b => { const st = { ...(app.S.prefs?.catStyle || {}) }; st[b.dataset.id] = { ...(st[b.dataset.id] || {}), icon: b.dataset.i }; cmd.setPref({ catStyle: st }); setTimeout(rerenderTop, 0); },
  'cs-reset': b => { const st = { ...(app.S.prefs?.catStyle || {}) }; delete st[b.dataset.id]; cmd.setPref({ catStyle: st }); setTimeout(rerenderTop, 0); },
  'cs-name': async b => { const n = $('#csName').value.trim(); if (!n) return fieldErr('csName', 'Enter a name'); result(await cmd.config.category({ op: 'rename', id: b.dataset.id, name: n }), 'Saved on this device'); setTimeout(rerenderTop, 0); },
  'pulse-hide': () => { const lay = scr.layoutFrom(app.S.prefs || {}); const l = lay.find(x => x.id === 'pulse'); if (l) l.hidden = true; cmd.setPref({ home: lay }); toast('Financial Pulse hidden. Turn it back on in Customize Home'); },
  'discard-keep': b => { b.closest('.discard')?.remove(); document.getElementById('fAmt')?.focus() || document.getElementById('fAmtF')?.focus(); },
  'discard-yes': () => { const s = ui.sheets.find(x => x.kind === 'form'); if (s) closeSheet(s.sid, false, true); },
  tab: b => { ui.tab = b.dataset.tab; ui.pages = []; window.scrollTo(0, 0); schedule(); },
  new: b => openForm({ type: b.dataset.type, account: b.dataset.account, to: b.dataset.to, pocket: b.dataset.pocket, investment: b.dataset.investment, project: b.dataset.project }, b),
  fab: b => openForm({}, b),
  tx: b => openSheet('tx', { id: b.dataset.id }, b),
  'pay-bill': b => openForm({ type: 'BILL_PAYMENT', bill: b.dataset.id }, b),
  avail: b => openSheet('avail', {}, b), detail: b => openSheet('detail', { id: b.dataset.kind }, b),
  wallet: b => openSheet('wallet-d', { id: b.dataset.id }, b), cat: b => pushPage(b),
  invest: b => openSheet('invest', { id: b.dataset.id }, b), pocket: b => openSheet('pocket', { id: b.dataset.id }, b), project: b => openSheet('project', { id: b.dataset.id }, b),
  'sync-center': b => openSheet('sync', {}, b), settings: b => openSheet('settings', {}, b), customize: b => openSheet('customize', {}, b), 'customize-home': b => openSheet('customize', {}, b),
  diagnostics: b => openSheet('diag', {}, b), 'setup-info': b => openSheet('setup', {}, b), ...(__MONO_GAS_DEV__ ? {} : { lab: b => openSheet('lab', {}, b) }), 'add-wallet': b => openSheet('wallet', {}, b),
  starting: b => openSheet('start', { id: b.dataset.id }, b), 'rename-wallet': b => openSheet('rename', { id: b.dataset.id }, b), budget: b => openSheet('budget', { id: b.dataset.id }, b),
  'plan-edit': b => openSheet('plan', { props: { project: b.dataset.project, line: b.dataset.line, amount: b.dataset.amount } }, b), 'project-budget': b => openSheet('pb', { id: b.dataset.id }, b),
  'period-pick': b => openSheet('period', {}, b), 'period-set': b => { ui.period = b.dataset.p; ui.dayIdx = null; ui.calSel = null; if (ui.sheets.length) closeTop(); schedule(); },
  period: b => { const n = shiftPeriod(ui.period, Number(b.dataset.d)); const ctx = context(); if (n <= ctx.maxPeriod && n >= ctx.periodOpts.at(-1)) { ui.period = n; if (ui.tab === 'insights') { ui.chartEnd = n; ui.chartIdx = null; ui.dayIdx = null; ui.calSel = null; ui.chartAnim = true; } schedule(); } },
  ftype: b => { ui.fType = b.dataset.value; schedule(); }, faccount: b => { ui.fAccount = b.dataset.value; schedule(); },
  col: b => setPagePeriod(Number(b.dataset.i)),
  back: () => { const f = ui.pages.at(-1); if (!f) return; const id = f.id; transition(() => { ui.pages.pop(); ui.pendingScroll = f.ret; renderNow(); }, { name: 'cat-hero', from: view.querySelector('.cat-head .tx-icon'), to: () => view.querySelector(`[data-act=cat][data-id="${CSS.escape(id)}"] .tx-icon`), dir: -1 }); },
  pyear: b => { const pg = ui.pages.at(-1); const ctx = context(); const y = Math.max(Number(ctx.periodOpts.at(-1).slice(0, 4)), Math.min(Number(ctx.currentPeriod.slice(0, 4)), pg.year + Number(b.dataset.d))); pg.year = y; let p = `${y}-${pg.period.slice(5, 7)}`; if (p > ctx.currentPeriod) p = ctx.currentPeriod; pg.period = p; pg.all = false; schedule(); },
  'page-all': () => { const pg = ui.pages.at(-1); pg.all = true; $('#catDyn').innerHTML = ins.catDyn(context(), pg, ins.catPageSeries(context(), pg)); },
  iview: b => { ui.iview = b.dataset.v; ui.chartAnim = true; schedule(); },
  catfilter: b => { ui.catFilter = b.dataset.value; schedule(); },
  calday: b => { if (b.getAttribute('aria-disabled') === 'true') return; ui.calSel = b.dataset.date; schedule(); },
  'goto-activity': b => { ui.tab = 'activity'; ui.fType = b.dataset.type || ''; ui.pages = []; window.scrollTo(0, 0); schedule(); },
  // transaction form
  'ftype-set': b => { if (!formDraft) return; formDraft.type = b.dataset.value; formDraft.category = ''; formDraft.errors = {}; rerenderTop(); },
  chip: b => { const d = formDraft; if (!d) return; const g = b.dataset.group, v = b.dataset.value; d.edited = true; (d.touched ||= {})[g] = true; if (g === 'contexts') { d.contexts = d.contexts.includes(v) ? d.contexts.filter(x => x !== v) : [...d.contexts, v]; } else if (g === 'pmode') d.type = v; else d[g] = v; if (d.errors) delete d.errors[g]; if (g === 'account' && d.to === v) d.to = ''; rerenderTop(); },
  suggest: b => { if (!formDraft) return; formDraft.name = b.dataset.value; formDraft.edited = true; rerenderTop(); },
  'smart-apply': () => applySmart(),
  'smart-dismiss': () => { if (!formDraft) return; formDraft.smartOff = formDraft.name; updateSmart(); },
  flag: b => { if (formDraft) formDraft.flags[b.dataset.flag] = b.checked; },
  submit: b => submitForm(b.dataset.and === '1'),
  // detail actions
  'edit-tx': b => { const ctx = context(); const row = ctx.live.transactions.find(r => r.id === b.dataset.id); closeTop(); formDraft = draftFromTx(row, ctx.live); openSheet('form', {}, null); },
  'void-tx': async b => { if (!confirm('Void this transaction? History is kept.')) return; const r = await cmd.voidTransaction(b.dataset.id); result(r, 'Void saved on this device'); if (r.ok) closeTop(); },
  undo: async b => { if (__MONO_GAS_DEV__ && !confirm('Check with DEV Sheets and cancel only if the request never posted?')) return; result(await cmd.cancelOp(b.dataset.id), 'Removed from this device'); },
  check: async b => { const o = find(b.dataset.id); const r = o?.source === 'recovery' && !__MONO_GAS_DEV__ ? await cmd.reconcileDirect?.(b.dataset.id) : await cmd.checkOutcome(b.dataset.id); result(r, r?.state === 'committed' ? 'Confirmed: it was recorded' : 'Checked'); },
  'retry-queue': async b => { if (__MONO_GAS_DEV__) result(await cmd.retryQueued(b.dataset.id), 'Original request checked'); },
  'sync-now': async () => { result(await cmd.syncNow(), 'Sync finished'); },
  refresh: async () => { result(await cmd.refresh(), 'Refreshed'); },
  reconcile: async b => result(await cmd.reconcileOp(b.dataset.id), 'Reconciled'),
  'reconcile-direct': async b => result(await cmd.reconcileDirect(b.dataset.id), 'Outcome checked'),
  'retry-direct': async b => result(await cmd.retryDirectOp(b.dataset.id), 'Retried'),
  'retry-direct-intent': async b => result(await cmd.retryDirect(b.dataset.id), 'Retried'),
  'cancel-direct': async b => { if (confirm('Cancel this direct request? Sheets may already have recorded it.')) result(await cmd.cancelDirect(b.dataset.id), 'Cancelled'); },
  dismiss: b => result(cmd.dismissArchive(b.dataset.id), 'Dismissed'),
  'open-draft': b => { const r = cmd.reopenDraft(b.dataset.id); if (r.ok) { const ctx = context(); formDraft = newDraft(ctx.live, ctx.today, {}); Object.assign(formDraft, { type: r.draft.type, date: r.draft.date, name: r.draft.name, account: r.draft.account, to: r.draft.to, category: r.draft.category, bill: r.draft.bill, amountText: group(String(r.draft.idr)) }); closeTop(); openSheet('form', {}, null); } else toast('No draft to reopen', 'warn'); },
  'export-queue': () => download(__MONO_GAS_DEV__ ? 'mono-dev-private-recovery.json' : 'mono-private-queue-synthetic.json', JSON.stringify({ synthetic: !__MONO_GAS_DEV__, exportedAt: new Date(clock.now()).toISOString(), queue: app.S.queue, archives: app.S.archives, markers: app.S.markers, holds: app.S.holds, recovery: app.S.recovery, valuation: app.S.valuation, acked: [...app.acked()] }, null, 2)),
  'export-all': () => download('mono-raw-records-synthetic.json', JSON.stringify(Object.fromEntries(diagRows()), null, 2)),
  'export-project': b => { const ctx = context(); const v = sel.projectView(ctx.live, ctx.rows, b.dataset.id); const csv = ['date,name,category,account,idr,foreign'].concat(v.rows.map(r => [r.date, JSON.stringify(r.name || ''), sel.catName(ctx.live, r.category), r.account, r.idr, r.foreign ? `${r.foreign.currency} ${r.foreign.amount}` : ''].join(','))).join('\n'); download(`${v.name.replace(/[^A-Za-z0-9 _-]/g, '')}.csv`, csv, 'text/csv'); },
  'retry-boot': () => app.boot(),
  'privacy-toggle': b => { ui.privacy = b.checked; setPref('privacy', ui.privacy ? '1' : '0'); applyFlags(); },
  'vib-toggle': b => { cmd.setPref({ vibration: b.checked }); applyFlags(); },
  'smart-toggle': b => { cmd.setPref({ smart: b.checked }); toast(b.checked ? 'Smart Sync preview on' : 'Smart Sync off'); },
  'cust-move': b => { const lay = scr.layoutFrom(app.S.prefs || {}); const i = lay.findIndex(l => l.id === b.dataset.id); const j = i + Number(b.dataset.d); if (j < 0 || j >= lay.length) return; [lay[i], lay[j]] = [lay[j], lay[i]]; cmd.setPref({ home: lay }); },
  'wallet-more': () => { const t = ui.sheets.at(-1); if (t && t.kind === 'wallet-d') { t.limit = (t.limit || 12) + 25; rerenderTop(); } },
  'cust-reset': () => { cmd.setPref({ home: scr.defaultLayout() }); },
  'cust-toggle': b => { const lay = scr.layoutFrom(app.S.prefs || {}); const l = lay.find(x => x.id === b.dataset.id); l.hidden = !b.checked; cmd.setPref({ home: lay }); },
  // forms in sheets
  'budget-save': async b => { const f = $('#budgetForm'); const mode = segVal('btype') || 'amount'; const scope = segVal('bscope') || 'DEFAULT'; const raw = digits($('#bVal').value); if (!raw && raw !== '0') return fieldErr('bVal', 'Enter a value'); if (mode === 'percent' && Number(raw) > 100) return fieldErr('bVal', 'Percent must be 0 to 100'); const r = await cmd.config.budget({ category: b.dataset.id, period: scope, mode, value: Number(raw) }); result(r, 'Budget saved on this device'); if (r.ok) closeTop(); },
  'budget-remove': async b => { const scope = segVal('bscope') || 'DEFAULT'; const r = await cmd.config.budget({ category: b.dataset.id, period: scope, remove: true }); result(r, 'Budget removal saved on this device'); if (r.ok) closeTop(); },
  'val-save': async b => { const v = digits($('#vVal').value); const cap = digits($('#vCapital')?.value); if (!v) return fieldErr('vVal', 'Enter a value'); const owner = ui.sheets.at(-1)?.sid;
    const r = await cmd.valuation({ investment: b.dataset.id, value: Number(v), capital: cap ? Number(cap) : '', at: $('#vAt').value });
    result(r, __MONO_GAS_DEV__ ? 'Valuation confirmed in DEV Sheets' : (r.ok && r.state === 'uncertain' ? 'Outcome uncertain' : 'Valuation sent'));
    schedule(); if (ui.sheets.at(-1)?.sid === owner) rerenderTop(); },
  'start-save': async b => { const v = digits($('#sVal').value); if (v === '') return fieldErr('sVal', 'Enter a balance'); const r = await cmd.startingPoint({ account: b.dataset.id, newBalance: Number(v) }); result(r, 'Starting point sent'); if (r.ok !== false) closeTop(); },
  'pocket-edit': b => openSheet('pocketedit', { id: b.dataset.id }, b),
  'pocket-save': async b => { const n = $('#pkName').value.trim(); const t = Number($('#pkTarget').value.replace(/[^0-9]/g, '')); if (!n) return fieldErr('pkName', 'Enter a name'); if (!Number.isFinite(t) || t < 0) return fieldErr('pkTarget', 'Enter a target'); const r = await cmd.config.editPocket({ id: b.dataset.id, name: n, target: t }); result(r, 'Saved on this device'); if (r.ok) closeTop(); },
  'pocket-restore': async b => { const r = await cmd.config.editPocket({ id: b.dataset.id, archived: false }); result(r, 'Restore saved on this device'); },
  'rename-save': async b => { const n = $('#rName').value.trim(); if (!n) return fieldErr('rName', 'Enter a name'); const r = await cmd.config.editWallet({ id: b.dataset.id, name: n }); result(r, 'Saved on this device'); if (r.ok) closeTop(); },
  'wallet-save': async () => { const n = $('#wName').value.trim(); if (!n) return fieldErr('wName', 'Enter a name'); const r = await cmd.config.addWallet({ name: n, brand: $('#wBrand').value, type: 'BANK', opening: Number(digits($('#wOpen').value) || 0) }); result(r, 'Account saved on this device'); if (r.ok) closeTop(); },
  'plan-save': async () => { const f = $('#planForm'); const v = digits($('#pAmt').value); if (!v) return fieldErr('pAmt', 'Enter an amount'); const ctx = context(); const pr = ctx.live.projects.find(p => p.id === f.dataset.project); const line = pr.plan.find(l => l.id === f.dataset.line); const r = await cmd.config.projectPlan({ project: f.dataset.project, line: f.dataset.line, amount: Number(v), expected: line?.amount }); result(r, 'Plan saved on this device'); if (r.ok) closeTop(); },
  'pb-save': async () => { const f = $('#pbForm'); const v = digits($('#pbVal').value); if (!v) return fieldErr('pbVal', 'Enter a budget'); const r = await cmd.saveProject({ id: f.dataset.id, budget: Number(v) }); result(r, 'Project saved'); if (r.ok !== false) closeTop(); },
  'archive-pocket': async b => { const r = await cmd.config.editPocket({ id: b.dataset.id, archived: true }); result(r, 'Archive saved on this device'); if (r.ok) closeTop(); },
  manage: b => openSheet('manage', {}, b),
  'cat-add': async () => { const n = $('#mcName').value.trim(); if (!n) return fieldErr('mcName', 'Enter a name'); const parent = $('#mcParent').value; const r = await cmd.config.category({ op: 'add', name: n, parent, type: 'EXPENSE' }); result(r, 'Category saved on this device'); rerenderTop(); },
  'cat-toggle': async b => { result(await cmd.config.category({ op: b.dataset.op, id: b.dataset.id }), 'Saved on this device'); rerenderTop(); },
  'cat-rename': async b => { const n = prompt('New name'); if (!n || !n.trim()) return; result(await cmd.config.category({ op: 'rename', id: b.dataset.id, name: n.trim() }), 'Saved on this device'); rerenderTop(); },
  'ctx-add': async () => { const n = $('#mxName').value.trim(); if (!n) return fieldErr('mxName', 'Enter a name'); result(await cmd.config.context({ op: 'add', name: n }), 'Context saved on this device'); rerenderTop(); },
  'ctx-toggle': async b => { result(await cmd.config.context({ op: b.dataset.op, id: b.dataset.id }), 'Saved on this device'); rerenderTop(); },
  'ctx-rename': async b => { const n = prompt('New name'); if (!n || !n.trim()) return; result(await cmd.config.context({ op: 'rename', id: b.dataset.id, name: n.trim() }), 'Saved on this device'); rerenderTop(); },
  'targets-save': async () => { const t = { needs: Number(digits($('#gt_needs').value) || 0), wants: Number(digits($('#gt_wants').value) || 0), savings: Number(digits($('#gt_savings').value) || 0) }; if (t.needs + t.wants + t.savings !== 100) return fieldErr('gt_needs', `Targets total ${t.needs + t.wants + t.savings}, not 100`); result(await cmd.config.groupTargets(t), 'Targets saved on this device'); },
  ...(__MONO_GAS_DEV__ ? {} : { 'lab-fault': b => labFault(b.dataset.id), 'lab-clear': () => { backend.clearFaults(); world.storage.clearFaults(); world.locks.available = true; world.locks.forceBusy.clear(); toast('Armed faults cleared'); rerenderTop(); },
  'lab-reset': () => { if (!confirm('Reset all synthetic data on this device? Only MONO-SYNTH keys are removed.')) return; world.resetSynthetic(); location.reload(); } }),
};
const segVal = id => document.querySelector(`.sheet [data-seg="${id}"] [aria-checked="true"]`)?.dataset.value;
function fieldErr(id, msg) { const el = document.getElementById(id); el?.closest('.field')?.classList.add('has-err'); el?.focus(); toast(msg, 'warn'); }
function closeAll() { for (const s of [...ui.sheets]) closeSheet(s.sid, true, true); }
function download(name, text, type = 'application/json') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

// ---------- Scenario Lab ----------
const SYNC = ['monoSync082', 'monoSyncRecovery086'];
const arm = (rule, methods = SYNC) => methods.forEach(m => backend.addFault({ method: m, times: 1, ...rule }));
function labFault(id) {
  const t = clock; let msg = '';
  switch (id) {
    case 'lose-after': arm({ point: 'after-commit', effect: 'lose' }); msg = 'Next sync commits, then its response is lost'; break;
    case 'lose-before': arm({ point: 'before', effect: 'lose' }); msg = 'Next sync request never arrives'; break;
    case 'http0': arm({ point: 'after-commit', effect: 'transport-error' }); msg = 'Next sync commits, then fails with HTTP 0'; break;
    case 'busy': arm({ point: 'busy' }); msg = 'Next sync finds the server lock busy'; break;
    case 'delay': arm({ point: 'after-commit', effect: 'delay', ms: 60000 }); msg = 'Next sync reply is delayed 60 s'; break;
    case 'partial': arm({ point: 'after-commit', effect: 'partial', n: 1 }); msg = 'Next sync processes one item then rejects the next'; break;
    case 'malformed': arm({ point: 'after-commit', effect: 'malformed' }); msg = 'Next sync reply is malformed'; break;
    case 'wrong-receipt': arm({ point: 'after-commit', effect: 'wrong-receipt' }); msg = 'Next sync reply carries an unknown receipt'; break;
    case 'stale': arm({ point: 'after-commit', effect: 'stale-view' }); msg = 'Next sync returns an older snapshot'; break;
    case 'after-start': arm({ point: 'after-commit', effect: 'fail-after-start' }); msg = 'Next sync fails after START'; break;
    case 'val-lose': backend.addFault({ method: 'monoValuationLive', point: 'after-commit', effect: 'lose', times: 1 }); msg = 'Next valuation commits but its reply is lost'; break;
    case 'refresh-lose': backend.addFault({ method: 'monoSync082', point: 'before', effect: 'lose', times: 1 }); backend.addFault({ method: 'monoReadLive', point: 'before', effect: 'lose', times: 1 }); msg = 'Next refresh request is lost'; break;
    case 'quota': world.storage.fail('write', /^q:/, { times: 1, kind: 'quota' }); msg = 'Next queue write hits device quota'; break;
    case 'read-fail': world.storage.fail('read', undefined, { times: 1 }); msg = 'Next storage read fails'; break;
    case 'cp-fail': world.storage.fail('write', 'snapshot', { times: 1 }); msg = 'Next checkpoint write fails'; break;
    case 'lock-off': world.locks.available = !world.locks.available; msg = world.locks.available ? 'Locks available' : 'Locks unavailable (fail closed)'; break;
    case 'lock-busy': { const n = 'mono:admission'; world.locks.forceBusy.has(n) ? world.locks.forceBusy.delete(n) : world.locks.forceBusy.add(n); msg = world.locks.forceBusy.has(n) ? 'Another tab now holds the lock' : 'Lock released'; break; }
    case 'reload': location.reload(); return;
    case 'ext-edit': { const r = backend.db.transactions.find(x => x.type === 'EXPENSE' && x.status === 'ACTIVE'); if (r) { backend.external.edit(r.id, { name: `${r.name || 'Edited'} (other device)` }); msg = 'Another device edited a transaction'; } break; }
    case 'ext-two': { const ctx = context(); for (let i = 0; i < 2; i++) { const d = { ...toDraftPayload(newDraft(ctx.live, ctx.today, {}), ctx.live), type: 'EXPENSE', category: 'coffee', name: `Other tab ${i + 1}`, idr: 25000 + i * 1000 }; cmd.createTransaction(d); } msg = 'Another tab saved 2 pending changes'; break; }
    case 'ext-close': { const ctx = context(); backend.external.closePeriod(ctx.currentPeriod); msg = 'Current period closed on the server only'; break; }
    case 't10': t.advance(10000); msg = 'Advanced 10 s'; break;
    case 't50': t.advance(50000); msg = 'Advanced 50 s'; break;
    case 't7m': t.advance(420000); msg = 'Advanced 7 min'; break;
  }
  toast(msg); app.reload?.(); schedule(); rerenderTop();
}

// ---------- listeners ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (b.matches('input[type=checkbox]')) return;            // handled on change
  const a = actions[b.dataset.act]; if (!a) return; e.preventDefault(); a(b, e);
});
document.addEventListener('change', e => { const b = e.target.closest('input[type=checkbox][data-act]'); if (b) actions[b.dataset.act]?.(b, e); });
$('#fab').addEventListener('click', e => actions.fab(e.currentTarget));
$('#settingsBtn').addEventListener('click', e => actions.settings(e.currentTarget));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheets.length) { e.preventDefault(); closeTop(); } if (e.key === 'Tab' && ui.sheets.length) trapFocus(e); });
function trapFocus(e) { const p = sheetsHost.querySelector('.sheet:last-child .sheet-panel'); if (!p) return; const f = [...p.querySelectorAll('button,input,select,textarea,[href],[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'q') { ui.query = el.value; schedule(); return; }
  if (el.dataset?.in && formDraft) {
    const k = el.dataset.in; const d = formDraft; d.edited = true;
    if (k === 'amountText') { el.value = group(el.value); d.amountText = el.value; delete d.errors?.amount; }
    else if (k === 'foreignText') { d.foreignText = el.value.replace(/[^\d.]/g, ''); el.value = d.foreignText; updateFx(); }
    else if (k === 'fx') { d.fx = el.value.replace(/[^\d.]/g, ''); updateFx(); }
    else if (k === 'name') { d.name = el.value; updateSuggest(); updateSmart(); } else if (k === 'date') d.date = el.value;
  } else if (['bVal', 'vVal', 'sVal', 'pAmt', 'pbVal', 'wOpen', 'gt_needs', 'gt_wants', 'gt_savings'].includes(el.id)) { const s = digits(el.value); el.value = s ? Number(s).toLocaleString('en-US') : ''; el.closest('.field')?.classList.remove('has-err'); }
  else if (!__MONO_GAS_DEV__ && el.dataset?.act === 'lab-latency') { backend.state.latency = Number(el.value); $('#latV').textContent = `${el.value} ms`; }
});
function updateFx() { const d = formDraft; const out = $('#fxOut'); if (out) out.textContent = `= ${rp(Math.round(Number(d.foreignText || 0) * Number(d.fx || 0)))}`; }
// Smart entry: a local, deterministic suggestion from confirmed records with the same name. It only fills fields on request and never replaces a choice the user made.
const smartNow = () => { const ctx = context(); return { ctx, sg: smartFor(formDraft, ctx) }; };
function updateSmart() { const box = $('#smart'); if (!box) return; const x = smartNow(); const html = x && x.sg ? smartHtml(x.ctx.live, formDraft, x.sg) : ''; box.hidden = !html; if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; } }
function applySmart() {
  const x = smartNow(); if (!x || !x.sg) return; const d = formDraft; const sg = x.sg; const t = d.touched || (d.touched = {}); const kept = [];
  if (sg.category) { if (!d.category || !t.category) d.category = sg.category; else if (d.category !== sg.category) kept.push('category'); }
  if (sg.account) { if (!t.account) d.account = sg.account; else if (d.account !== sg.account) kept.push('account'); }
  if (sg.contexts.length) { if (!d.contexts.length || !t.contexts) d.contexts = [...new Set([...d.contexts, ...sg.contexts])]; }
  d.smartApplied = true; if (d.errors) { delete d.errors.category; } rerenderTop(); toast(kept.length ? `Suggestion applied. Kept your ${kept.join(' and ')}.` : 'Suggestion applied', 'ok');
}
function updateSuggest() {
  const box = $('#suggest'); if (!box) return; const ctx = context(); const names = [...new Set(ctx.rows.filter(r => r.name).map(r => r.name))];
  const list = formDraft.name ? suggestNotes(names, formDraft.name) : []; box.hidden = !list.length;
  box.innerHTML = list.map(n => `<button type="button" class="chip sm" data-act="suggest" data-value="${esc(n)}">${esc(n)}</button>`).join('');
}
// segmented controls (settings + budget + insights + form type)
document.addEventListener('click', e => {
  const b = e.target.closest('.seg [role=radio]'); if (!b) return; const seg = b.closest('.seg'); const id = seg.dataset.seg;
  if (b.dataset.act && b.dataset.act !== 'seg') return;      // form type uses ftype-set
  const v = b.dataset.value; seg.querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', String(x === b))); placeIndicators(seg.parentElement);
  if (id === 'imode') { ui.modeAnim = true; ui.imode = v; ui.dayIdx = null; ui.calSel = null; ui.chartAnim = true; schedule(); }
  else if (id === 'tripview') { ui.tripView = v; const st = b.closest('.sheet-panel')?.querySelector('.kpi-stack'); if (st) { st.dataset.mode = v; st.querySelector('.k-total')?.setAttribute('aria-hidden', String(v !== 'total')); st.querySelector('.k-daily')?.setAttribute('aria-hidden', String(v !== 'daily')); } }
  else if (id === 'theme') { ui.theme = v; setPref('theme', v); applyFlags(); }
  else if (id === 'motion') { ui.motion = v; setPref('motion', v); applyFlags(); }
  else if (id === 'syncmode') { cmd.setPref({ syncMode: v }); setupInterval(); }
  else if (id === 'lang') cmd.setPref({ lang: v });
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyFlags);

// interval sync is opt-in; Smart Sync stays off unless the user enables it
let intervalId = null;
function setupInterval() { clearInterval(intervalId); if (__MONO_GAS_DEV__) return; if ((app.S.prefs?.syncMode || 'manual') === 'interval') intervalId = setInterval(() => { if (!app.S.active && app.get().summary.unresolved) cmd.syncNow({ source: 'interval' }); }, 180000); }

// sync chip text ages with time without re-reading storage
// Elapsed-time labels ("Synced · 2 min ago") are the only thing a clock tick changes, so the tick updates only those: the sync chip and, when open, the sync sheet.
// The screen itself is never rebuilt by the clock; state changes (sync results, saves) are what schedule a render.
function tick() { if (document.visibilityState !== 'visible' || interacting) return; const ctx = context(); if (!ctx.ready) return; const html = scr.syncChip(ctx.state.summary, clock.now(), ctx.state.checkpoint.value?.verifiedAt084); if (syncHost.dataset.h !== html) { syncHost.innerHTML = html; syncHost.dataset.h = html; } renderSheets(ctx); }
setInterval(tick, 15000);

// ---------- start ----------
watchScroll(hdr);
addEventListener('scroll', () => { const pt = document.querySelector('.page-top'); if (pt) pt.classList.toggle('compact', window.scrollY > 140); }, { passive: true });
render();
app.boot().then(() => { setupInterval(); applyFlags(); schedule(); });
if (!__MONO_GAS_DEV__) window.MONO = { world, app, cmd, ui, openSheet, closeAll, render: schedule, renderNow, tick, stats, roll: rollNumber };   // inspected by browser tests

// Home customization: drag the grip to reorder. Rows track the finger; neighbours slide out of the way; one preference write on drop.
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.cust .grip'); if (!g) return; const row = g.closest('.cust-row'); const list = row.parentElement; const rows = [...list.children];
  const from = rows.indexOf(row); const h = row.offsetHeight; const y0 = e.clientY; let to = from; e.preventDefault(); g.setPointerCapture?.(e.pointerId); row.classList.add('lift'); list.classList.add('dragging');
  const move = ev => { const dy = ev.clientY - y0; row.style.transform = `translateY(${dy}px)`; to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
    rows.forEach((r, i) => { if (r === row) return; const sh = from < to && i > from && i <= to ? -h : from > to && i < from && i >= to ? h : 0; r.style.transform = sh ? `translateY(${sh}px)` : ''; }); };
  const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); rows.forEach(r => { r.style.transform = ''; }); row.classList.remove('lift'); list.classList.remove('dragging'); if (to !== from) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, true), 400); }
    if (to !== from) { const lay = scr.layoutFrom(app.S.prefs || {}); const [m] = lay.splice(from, 1); lay.splice(to, 0, m); cmd.setPref({ home: lay }); } };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});

// Investment Journey scrub: nearest recorded valuation. Handler reads the points embedded in the chart, so it never recomputes finance.
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.jchart'); if (!el) return; const pts = JSON.parse(el.dataset.pts || '[]'); if (!pts.length) return; el.setPointerCapture?.(e.pointerId);
  const pick = ev => { const r = el.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * 320; const p = pts.reduce((a, q) => (Math.abs(q.x - x) < Math.abs(a.x - x) ? q : a)); const d = el.querySelector('.jc-sel'); d.setAttribute('cx', p.x); d.setAttribute('cy', p.y);
    const out = document.getElementById('jreadout'); if (out) out.innerHTML = `<strong>${esc(p.at)}</strong><span>Value <b class="sensitive">${esc(rp(p.value))}</b></span><span>Invested <b class="sensitive">${esc(rp(p.capital))}</b></span><span class="${p.diff >= 0 ? 'pos' : 'neg'}">Difference <b class="sensitive">${p.diff >= 0 ? '+' : '−'}${esc(rp(Math.abs(p.diff)))}</b></span>`; };
  pick(e); const mv = ev => pick(ev); const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
});

document.addEventListener('change', e => { const f = e.target.closest('select[data-filter]'); if (!f) return; ui[f.dataset.filter] = f.value; schedule(); });
