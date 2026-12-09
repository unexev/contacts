// Age range filter of the contact list, stored as "min-max" (either end may be empty).
// It is sent as `edad:` terms joined to the search with `&`, which the backend
// already reads as an intersection, so no extra query parameter is needed.

export const AGE_FILTER_RE = /^\d{0,3}-\d{0,3}$/;

/** `{ min, max }` with numbers or null; ends in the wrong order are swapped. */
export function parseAgeFilter(value) {
  if (typeof value !== 'string' || !AGE_FILTER_RE.test(value)) return { min: null, max: null };
  const [a, b] = value.split('-').map((s) => (s === '' ? null : Math.min(Number(s), 150)));
  if (a !== null && b !== null && a > b) return { min: b, max: a };
  return { min: a, max: b };
}

export function ageFilterActive(value) {
  const { min, max } = parseAgeFilter(value);
  return min !== null || max !== null;
}

/** "23–24", "23" for an exact age, "≥ 30" or "≤ 23"; '' when off. */
export function ageFilterLabel(value) {
  const { min, max } = parseAgeFilter(value);
  if (min !== null && max !== null) return min === max ? String(min) : `${min}–${max}`;
  if (min !== null) return `≥ ${min}`;
  if (max !== null) return `≤ ${max}`;
  return '';
}

/** The search sent to the backend: the typed text plus the age terms. */
export function searchWithAge(search, value) {
  const { min, max } = parseAgeFilter(value);
  const parts = [];
  if (search && search.trim()) parts.push(search);
  if (min !== null) parts.push(`edad:>=${min}`);
  if (max !== null) parts.push(`edad:<=${max}`);
  return parts.join('&');
}
