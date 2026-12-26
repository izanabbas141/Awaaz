/** All business days are Asia/Karachi calendar days (UTC+05:00, no daylight saving). */
const OFFSET = 5 * 3600000, DAY = 86400000;
export const datePK = (d = new Date()) => new Date(+new Date(d) + OFFSET).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const instantPK = (day, time = '09:00') => new Date(day + 'T' + time + ':00+05:00').toISOString();
const monthStart = day => day.slice(0, 7) + '-01';
/** Resolve a named period (or custom dates) to inclusive days plus the equally long previous period. */
export function range(period = 'today', from, to, now = new Date()) {
  const today = datePK(now); let a = today, b = today, pa, pb;
  if (period === 'custom') { if (!from || !to || from > to || daysBetween(from, to) > 1830) throw Error('RANGE_INVALID'); a = from; b = to; }
  else if (period === 'yesterday') a = b = addDays(today, -1);
  else if (period === 'week' || period === '7d') a = addDays(today, -6);
  else if (period === '30d') a = addDays(today, -29);
  else if (period === 'month') { a = monthStart(today); pa = monthStart(addDays(a, -1)); const end = addDays(a, -1); pb = addDays(pa, daysBetween(a, b)); if (pb > end) pb = end; }
  else if (period === 'lastMonth') { b = addDays(monthStart(today), -1); a = monthStart(b); pb = addDays(a, -1); pa = monthStart(pb); }
  else if (period === 'year') { a = today.slice(0, 4) + '-01-01'; const y = Number(today.slice(0, 4)) - 1; pa = y + '-01-01'; pb = addDays(pa, daysBetween(a, b)); }
  else if (period !== 'today') throw Error('RANGE_INVALID');
  const length = daysBetween(a, b) + 1; pb ??= addDays(a, -1); pa ??= addDays(pb, 1 - length);
  return {period, from: a, to: b, prevFrom: pa, prevTo: pb, days: length};
}
