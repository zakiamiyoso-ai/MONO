// Financial period helpers (25th through 24th, Asia/Jakarta calendar dates).
// Mirrors monoPeriodForDate_ in Code.gs for presentation only; authoritative logic stays on the server.
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function periodForDate(iso) {
  if (typeof iso !== 'string' || !ISO.test(iso)) throw new Error('Expected YYYY-MM-DD');
  const [y, m, d] = iso.split('-').map(Number);
  if (new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== iso) throw new Error(`Invalid date: ${iso}`);
  const end = new Date(Date.UTC(y, m - 1 + (d >= 25 ? 1 : 0), 24));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 25));
  return {
    period_id: end.toISOString().slice(0, 7),
    start_date: start.toISOString().slice(0, 10),
    end_date: end.toISOString().slice(0, 10),
  };
}

export function shiftPeriod(periodId, delta) {
  const [y, m] = periodId.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function periodDayInfo(periodId, todayIso) {
  const [y, m] = periodId.split('-').map(Number);
  const start = Date.UTC(y, m - 2, 25);
  const end = Date.UTC(y, m - 1, 24);
  const now = Date.parse(`${todayIso}T00:00:00Z`);
  const days = Math.round((end - start) / 864e5) + 1;
  const elapsed = Math.max(0, Math.min(days, Math.floor((now - start) / 864e5) + 1));
  return { days, elapsed, fraction: elapsed / days, active: now >= start && now <= end };
}
