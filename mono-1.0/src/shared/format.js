export const LOCALE = 'en-US'; // matches v0.9.1 grouping; Indonesian grouping is an open UX decision.

export function formatRp(value) {
  const n = Math.round(Number(value) || 0);
  return `Rp ${n.toLocaleString(LOCALE)}`;
}

export function formatPeriodName(periodId, locale = 'en-GB', short = false) {
  const [y, m] = periodId.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)));
}

export function formatDay(iso, locale = 'en-GB') {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`));
}
