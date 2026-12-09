// Pure helpers for a contact's partner history (dates are 'YYYY-MM-DD').

function parseDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(y, mo - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== mo - 1 || check.getDate() !== d) return null;
  return { y, m: mo, d };
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Day of the month on which the anniversary of `startDate` falls in `year` (29 Feb -> 28 Feb in non-leap years). */
export function anniversaryDay(startDate, year) {
  const s = parseDate(startDate);
  if (!s) return null;
  return s.m === 2 && s.d === 29 && !isLeap(year) ? 28 : s.d;
}

/** Completed years from `start` to `to`, never negative. */
function yearsBetween(start, to) {
  let years = to.y - start.y;
  const day = anniversaryDay(`${start.y}-${String(start.m).padStart(2, '0')}-${String(start.d).padStart(2, '0')}`, to.y);
  if (to.m < start.m || (to.m === start.m && to.d < day)) years--;
  return Math.max(0, years);
}

/** { current, years, anniversary } for one partnership. Only a current partner has an anniversary. */
export function partnershipSummary(p, today = new Date()) {
  const start = parseDate(p?.start_date);
  const current = !p?.end_date;
  const to = current ? { y: today.getFullYear(), m: today.getMonth() + 1, d: today.getDate() } : parseDate(p.end_date);
  return {
    current,
    years: start && to ? yearsBetween(start, to) : null,
    anniversary: current && start ? { month: start.m, day: start.d } : null,
  };
}

/** Current first, then newest start first, undated last. Does not mutate the input. */
export function sortPartnerships(list) {
  return [...list].sort((a, b) => {
    const ca = a.end_date ? 1 : 0;
    const cb = b.end_date ? 1 : 0;
    if (ca !== cb) return ca - cb;
    const sa = a.start_date || '';
    const sb = b.start_date || '';
    if (!sa !== !sb) return sa ? -1 : 1;
    return sb.localeCompare(sa);
  });
}
