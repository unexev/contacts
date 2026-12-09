/** A contact's partner history: years, anniversary, ordering and form validation. Pure, runs under `node --test`. */
// The explicit extension lets `node --test` resolve this file; tsconfig does not allow it.
// @ts-ignore TS5097
import { parseDate, toIsoDate, dateSortKey } from "./dates.ts";

export interface PartnershipDates {
  start_date?: string | null;
  end_date?: string | null;
}

export interface PartnershipSummary {
  current: boolean;
  years: number | null;
  anniversary: { month: number; day: number } | null;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Day of the month on which the anniversary of `startDate` falls in `year` (29 Feb -> 28 Feb in non-leap years). */
export function anniversaryDay(startDate: string | null | undefined, year: number): number | null {
  const s = parseDate(startDate);
  if (!s) return null;
  return s.month === 2 && s.day === 29 && !isLeap(year) ? 28 : s.day;
}

/** Completed years from the start to `to`, never negative. */
function yearsBetween(startDate: string, to: { year: number; month: number; day: number }): number {
  const s = parseDate(startDate)!;
  const ann = anniversaryDay(startDate, to.year)!;
  let years = to.year - s.year;
  if (to.month < s.month || (to.month === s.month && to.day < ann)) years--;
  return Math.max(0, years);
}

/** { current, years, anniversary } for one partnership. Only a current partner has an anniversary. */
export function partnershipSummary(p: PartnershipDates, today: Date = new Date()): PartnershipSummary {
  const start = parseDate(p.start_date);
  const current = !p.end_date;
  const to = current ? { year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate() } : parseDate(p.end_date);
  return {
    current,
    years: start && to ? yearsBetween(p.start_date as string, to) : null,
    anniversary: current && start ? { month: start.month, day: start.day } : null,
  };
}

/** Current first, then newest start first, undated last. Does not mutate the input. */
export function sortPartnerships<T extends PartnershipDates>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const ca = a.end_date ? 1 : 0;
    const cb = b.end_date ? 1 : 0;
    if (ca !== cb) return ca - cb;
    const sa = dateSortKey(a.start_date);
    const sb = dateSortKey(b.start_date);
    if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
    return (sb ?? 0) - (sa ?? 0);
  });
}

export interface PartnershipInput {
  name: string;
  /** ISO or DD/MM/YYYY as typed; empty means unset. */
  start?: string;
  end?: string;
}

export type PartnershipValidation =
  | { ok: true; value: { name: string; start: string | null; end: string | null } }
  | { ok: false; error: "name" | "date" | "dateOrder" };

export function validatePartnershipInput(input: PartnershipInput): PartnershipValidation {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "name" };
  const start = (input.start ?? "").trim();
  const end = (input.end ?? "").trim();
  if ((start && !parseDate(start)) || (end && !parseDate(end))) return { ok: false, error: "date" };
  if (start && end && dateSortKey(end)! < dateSortKey(start)!) return { ok: false, error: "dateOrder" };
  return { ok: true, value: { name, start: start ? toIsoDate(start) : null, end: end ? toIsoDate(end) : null } };
}
