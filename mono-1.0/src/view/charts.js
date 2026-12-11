// View layer · chart markup. Pure functions of selector output. Charts never compute finance; they plot what selectors return.
import { esc, rp } from './dom.js';
import { periodLabel } from './labels.js';

export const SEG_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)'];

export function donut(groups, total, { max = 6 } = {}) {
  const top = groups.slice(0, max); const rest = groups.slice(max); const restAmt = rest.reduce((s, g) => s + g.amount, 0);
  const segs = top.map((g, i) => ({ ...g, color: SEG_COLORS[i % SEG_COLORS.length] })); if (restAmt) segs.push({ id: 'other', name: `${rest.length} more`, amount: restAmt, pct: total ? (restAmt / total) * 100 : 0, color: 'var(--line-strong)' });
  const R = 40, C = 2 * Math.PI * R; let acc = 0; const gap = segs.length > 1 ? 1.4 : 0;
  const arcs = segs.map((s, i) => { const len = (C * s.pct) / 100; const a = acc; acc += len; const vis = Math.max(0, len - gap); return `<circle class="dseg" data-i="${i}" cx="50" cy="50" r="${R}" style="stroke:${s.color}" stroke-dasharray="${vis.toFixed(2)} ${(C - vis).toFixed(2)}" stroke-dashoffset="${(-a).toFixed(2)}"/>`; }).join('');
  const meta = esc(JSON.stringify(segs.map(s => ({ n: s.name, a: s.amount, p: Math.round(s.pct), x: s.id === 'other' ? 1 : 0, c: s.pct })))) ;
  // The ring is SVG so selection can animate (stroke width and opacity transition); the legend stays the accessible, navigable list.
  return { segs, html: `<div class="donut-wrap"><div class="donut" role="group" aria-label="Spending split by category. Drag across the ring or use arrow keys to inspect a category." tabindex="0" data-segs="${meta}" data-total="${total}"><svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle class="dtrack" cx="50" cy="50" r="${R}"/>${arcs}</svg><div class="hole" aria-live="polite"><span class="small d-name">Total spent</span><strong class="money sensitive d-amt" data-roll="${total}">${esc(rp(total))}</strong></div></div>
    <ul class="legend">${segs.map((s, i) => `<li><button type="button" class="legend-row" data-act="cat" data-id="${esc(s.id)}" data-i="${i}" ${s.id === 'other' ? 'disabled' : ''}><span class="dot" style="background:${s.color}"></span><span class="lg-name">${esc(s.name)}</span><b>${Math.round(s.pct)}%</b></button></li>`).join('') || '<li class="small">No spending recorded.</li>'}</ul></div>` };
}

// series: [{period, amount|null, budget|null, missing, over}]; one shared scale so bars and budget marks are comparable.
export function monthly(series, active) {
  const max = Math.max(1, ...series.flatMap(s => [s.amount || 0, s.budget || 0]));
  const pct = v => (v / max) * 100;
  return `<div class="monthly" role="group" aria-label="Spending by financial period, 12 periods" data-scrub="1">${series.map((s, i) => {
    const over = s.budget != null && s.amount != null && s.amount > s.budget; const base = s.amount == null ? 0 : over ? s.budget : s.amount; const ov = over ? s.amount - s.budget : 0;
    const label = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${s.period}-15T00:00:00Z`)).slice(0, 3);   // month only; the year is in the readout and year chips
    const desc = s.future ? `${periodLabel(s.period)}: not yet` : s.missing ? `${periodLabel(s.period)}: no data` : `${periodLabel(s.period)}: ${rp(s.amount)}${s.budget != null ? `, budget ${rp(s.budget)}${over ? ', over budget' : ''}` : ''}`;
    return `<button class="col${i === active ? ' active' : ''}${s.missing ? ' missing' : ''}${s.future ? ' future' : ''}${over ? ' over' : ''}" type="button" data-act="col" data-i="${i}" aria-label="${esc(desc)}" aria-pressed="${i === active}">
      <span class="plot">${s.budget != null ? `<span class="budget-mark" style="bottom:${pct(s.budget)}%"></span>` : ''}
      ${s.missing ? '<span class="hatch"></span>' : s.amount === 0 ? '<span class="zero-tick"></span>' : `<span class="base" style="height:${pct(base)}%"></span>${ov ? `<span class="overbar" style="bottom:${pct(base)}%;height:${pct(ov)}%"></span>` : ''}`}</span>
      <span class="col-label">${esc(label)}</span></button>`;
  }).join('')}</div>`;
}
export function readout(s) {
  if (!s) return '';
  if (s.missing) return `<strong>${esc(periodLabel(s.period))}</strong><span class="small">No data for this period (not the same as zero).</span>`;
  const bud = s.budget == null ? '<span class="small">No budget set</span>' : s.amount > s.budget ? `<span class="badge bad">Over budget by <span class="sensitive">${esc(rp(s.amount - s.budget))}</span></span>` : `<span class="badge ok"><span class="sensitive">${esc(rp(s.budget - s.amount))}</span> under budget</span>`;
  return `<strong>${esc(periodLabel(s.period))}</strong><span class="money sensitive">${esc(rp(s.amount))}</span>${bud}`;
}
export function sparkline(points, w = 180, h = 44) {
  const max = Math.max(1, ...points.map(p => p.amount)); const step = w / Math.max(1, points.length - 1);
  const pts = points.map((p, i) => `${(i * step).toFixed(1)},${(h - 4 - (p.amount / max) * (h - 10)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Income trend, six periods"><polyline points="${pts}" fill="none" stroke="var(--income)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${points.map((p, i) => `<circle cx="${(i * step).toFixed(1)}" cy="${(h - 4 - (p.amount / max) * (h - 10)).toFixed(1)}" r="${i === points.length - 1 ? 3.5 : 2}" fill="var(--income)"/>`).join('')}</svg>`;
}

// ---------------- Daily cumulative chart (Insights 2.0) ----------------
// Pure SVG/HTML from selector output. Geometry only; every value is read from the series.
export const short = v => { const a = Math.abs(v); const s = a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'K' : String(Math.round(a)); return (v < 0 ? '−' : '') + s; };
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const dayLabel = iso => dayFmt.format(new Date(`${iso}T00:00:00Z`));
const W = 320, H = 168, X0 = 12, X1 = 308, YT = 14, YB = 146;
const smooth = pts => pts.map((q, i) => { if (!i) return `M${q[0].toFixed(1)} ${q[1].toFixed(1)}`; const a = pts[i - 1], c = (a[0] + q[0]) / 2; return `C${c.toFixed(1)} ${a[1].toFixed(1)} ${c.toFixed(1)} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }).join(' ');
export function dailyGeom(series) {
  const n = series.points.length; const maxData = Math.max(1, ...series.points.map(p => Math.max(p.cum || 0, p.prev || 0)));
  const max = Math.max(maxData, series.budget || 0) * 1.06;
  return { n, max, X: i => X0 + (n === 1 ? 0 : (i / (n - 1)) * (X1 - X0)), Y: v => YB - (Math.min(v, max) / max) * (YB - YT) };
}
export function dailyChart(series, idx, { id = 'dchart', label = 'Cumulative spending by day' } = {}) {
  const g = dailyGeom(series); const { X, Y, n } = g; const pts = series.points;
  const cur = pts.map(p => p.cum == null ? null : [X(p.i), Y(p.cum)]).filter(Boolean);
  const prevPts = pts.map(p => p.prev == null ? null : [X(p.i), Y(p.prev)]).filter(Boolean);
  const lastCur = cur.at(-1);
  const area = cur.length > 1 ? `${smooth(cur)} L${lastCur[0].toFixed(1)} ${YB} L${cur[0][0].toFixed(1)} ${YB} Z` : '';
  const fut = series.active && series.todayIdx < n - 1 ? [X(series.todayIdx), X(n - 1)] : null;
  const ticks = [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1].filter((v, i, a) => a.indexOf(v) === i);
  const bud = series.budget ? `<line class="dc-budget" x1="${X0}" x2="${X1}" y1="${Y(series.budget).toFixed(1)}" y2="${Y(series.budget).toFixed(1)}"/><text class="dc-budget-t" x="${X0}" y="${(Y(series.budget) - 4).toFixed(1)}">Budget ${short(series.budget)}</text>` : '';
  return `<div class="dchart" id="${id}" role="slider" tabindex="0" aria-label="${esc(label)}; use arrow keys or drag to pick a day" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${idx + 1}" data-n="${n}">
    <div class="dc-float dc-prev" aria-hidden="true"></div><div class="dc-float dc-cur" aria-hidden="true"></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;overflow:visible" aria-hidden="true" focusable="false">
      <defs><linearGradient id="${id}-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--cur-fill)" stop-opacity=".42"/><stop offset="1" stop-color="var(--cur-fill)" stop-opacity="0"/></linearGradient>
      <pattern id="${id}-h" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="2" height="6" fill="var(--hatch)"/></pattern></defs>
      ${fut ? `<rect x="${fut[0].toFixed(1)}" y="${YT}" width="${(fut[1] - fut[0]).toFixed(1)}" height="${YB - YT}" fill="url(#${id}-h)"/><text class="dc-fut" x="${((fut[0] + fut[1]) / 2).toFixed(1)}" y="${(YT + (YB - YT) / 2).toFixed(1)}" text-anchor="middle">not yet</text>` : ''}
      <line class="dc-base" x1="${X0}" x2="${X1}" y1="${YB}" y2="${YB}"/>${bud}
      ${prevPts.length > 1 ? `<path class="dc-prev-line" d="${smooth(prevPts)}" fill="none"/>` : ''}
      ${area ? `<path d="${area}" fill="url(#${id}-g)"/>` : ''}${cur.length > 1 ? `<path class="dc-cur-line" d="${smooth(cur)}" fill="none"/>` : ''}
      ${ticks.map(i => `<text class="dc-tick" x="${X(i).toFixed(1)}" y="${H - 4}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(dayLabel(pts[i].date))}</text>`).join('')}
      <line class="dc-x" x1="0" x2="0" y1="${YT - 4}" y2="${YB}"/><circle class="dc-dot" r="5" cx="0" cy="0"/>
    </svg></div>`;
}
// In-place update for scrubbing: moves the crosshair, dot and floating values without re-rendering (keeps pointer capture).
export function updateDaily(root, series, idx) {
  const g = dailyGeom(series); const p = series.points[idx]; if (!p) return; const x = g.X(idx);
  const x2 = root.querySelector('.dc-x'); x2.setAttribute('x1', x); x2.setAttribute('x2', x);
  const pct = (x / W) * 100; const prevEl = root.querySelector('.dc-prev'), curEl = root.querySelector('.dc-cur'), dot = root.querySelector('.dc-dot');
  prevEl.style.left = pct + '%'; prevEl.textContent = p.prev == null ? '' : short(p.prev); prevEl.style.display = p.prev == null ? 'none' : '';
  const has = p.cum != null; curEl.style.display = has ? '' : 'none'; dot.style.display = has ? '' : 'none';
  if (has) { curEl.style.left = `calc(${pct}% + 6px)`; curEl.textContent = short(p.cum); dot.setAttribute('cx', x); dot.setAttribute('cy', g.Y(p.cum)); }
  root.setAttribute('aria-valuenow', String(idx + 1)); root.setAttribute('aria-valuetext', `${dayLabel(p.date)}${has ? `, ${rp(p.cum)} cumulative` : ', not yet'}`);
  root.classList.toggle('flip-cur', pct > 78);
}

// ---------------- Investment Journey ----------------
// Two recorded series: invested capital (step line) and portfolio value (straight segments between recorded valuations only).
export function journeyChart(j) {
  if (!j.start || !j.vals.length) return '';
  const t0 = Date.parse(`${j.start}T00:00:00Z`); const t1 = Math.max(Date.parse(`${j.end}T00:00:00Z`), t0 + 864e5);
  const maxV = Math.max(1, ...j.vals.map(v => v.value), ...j.contribs.map(c => c.cum)) * 1.08;
  const X = d => 12 + ((Date.parse(`${d}T00:00:00Z`) - t0) / (t1 - t0)) * 296; const Y = v => 146 - (v / maxV) * 130;
  let step = ''; j.contribs.forEach((c, i) => { const x = X(c.date), prev = i ? Y(j.contribs[i - 1].cum) : Y(0); step += `${i ? 'L' : 'M'}${x.toFixed(1)} ${prev.toFixed(1)} L${x.toFixed(1)} ${Y(c.cum).toFixed(1)} `; });
  if (j.contribs.length) step += `L${X(j.end).toFixed(1)} ${Y(j.contribs.at(-1).cum).toFixed(1)}`;
  const vp = j.vals.map(v => [X(v.at), Y(v.value)]); const pts = j.vals.map(v => ({ x: +X(v.at).toFixed(1), y: +Y(v.value).toFixed(1), at: v.at, value: v.value, capital: v.capital, diff: v.diff }));
  return `<div class="jchart" role="img" tabindex="0" aria-label="Investment journey: invested capital ${esc(rp(j.capital))}, recorded value ${esc(rp(j.value))}" data-pts='${esc(JSON.stringify(pts))}'>
    <svg viewBox="0 0 320 168" width="100%" style="display:block;overflow:visible" aria-hidden="true"><line class="dc-base" x1="12" x2="308" y1="146" y2="146"/>
    <path d="${step}" class="jc-cap" fill="none"/><path d="${vp.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')}" class="jc-val" fill="none"/>
    ${vp.map((q, i) => `<circle class="jc-pt" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${i === vp.length - 1 ? 4.5 : 3}"/>`).join('')}<circle class="jc-sel dc-dot" r="5.5" cx="${vp.at(-1)[0].toFixed(1)}" cy="${vp.at(-1)[1].toFixed(1)}"/>
    <text class="dc-tick" x="12" y="164">${esc(dayLabel(j.start))}</text><text class="dc-tick" x="308" y="164" text-anchor="end">${esc(dayLabel(j.end))}</text></svg></div>`;
}

// Cash Flow: grouped income/spending bars per financial period on one shared scale, net printed under each group. Missing periods are hatched, never zero.
export function cashChart(list, active) {
  const max = Math.max(1, ...list.filter(x => !x.missing).flatMap(x => [x.income, x.spending]));
  const cols = list.map((x, i) => {
    const label = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${x.period}-15T00:00:00Z`)); const sel = x.period === active;
    if (x.missing) return `<button type="button" class="cf-col nd${sel ? ' active' : ''}" data-act="period-set" data-p="${x.period}" aria-label="${label}: no data" aria-pressed="${sel}"><span class="cf-bars"><span class="hatch"></span></span><span class="cf-l">${label}</span><span class="cf-n">—</span></button>`;
    const h = v => (v / max) * 100;
    return `<button type="button" class="cf-col${sel ? ' active' : ''}" data-act="period-set" data-p="${x.period}" aria-pressed="${sel}" aria-label="${label}: income ${rp(x.income)}, spending ${rp(x.spending)}, net ${rp(x.net)}"><span class="cf-bars"><i class="cf-in" style="--h:${h(x.income).toFixed(1)}%"></i><i class="cf-out" style="--h:${h(x.spending).toFixed(1)}%"></i></span><span class="cf-l">${label}</span><span class="cf-n ${x.net < 0 ? 'neg' : 'pos'}">${x.net < 0 ? '−' : '+'}${short(Math.abs(x.net))}</span></button>`;
  });
  return `<div class="cf-chart" role="group" aria-label="Income and spending by financial period">${cols.join('')}</div>`;
}
