// The explicit extension lets `node --test` resolve this file; tsconfig does not allow it.
// @ts-ignore TS5097
import { dateSortKey, parseDate } from './dates.ts';
export interface ContactListItem {
  contact_id: string;
  first_name: string;
  surname: string;
  middle_name?: string | null;
  birthdate?: string | null;
  gender?: string | null;
  relationship_status?: string | null;
  children_count?: number | null;
  [key: string]: any;
}

export type SortKey = 'first_name' | 'surname' | 'age_asc' | 'age_desc' | 'insertion_desc' | 'insertion_asc';
export type GenderFilter = 'MALE' | 'FEMALE' | 'UNSPECIFIED' | null;
export type CedulaFilterMode = 'all' | 'with' | 'without';
export type CedulaFilter = { mode: CedulaFilterMode };
export type PhoneFilter = { mode: 'all' | 'with' | 'without' };
export type RelationshipStatusFilter = 'SINGLE' | 'PARTNERED' | 'COHABITING' | 'UNSPECIFIED' | null;
export type ChildrenFilter = { mode: 'all' | 'with' | 'without' };
/** Ages in whole years, both ends included; a missing end is open. `{}` is off. */
export type AgeRange = { min?: number; max?: number };

// Backward-compat alias
export type DocumentFilterMode = CedulaFilterMode;
export type DocumentFilter = CedulaFilter;

export type OrganizationFilterMode = 'all' | 'with' | 'without' | 'specific';
export type OrganizationFilter = {
  mode: OrganizationFilterMode;
  organizationId?: string;
};

export type MaritalStatusFilterMode = 'all' | 'with' | 'without' | 'specific';
export type MaritalStatusFilter = {
  mode: MaritalStatusFilterMode;
  statusId?: string;
};

export type SearchFilter =
  | { type: 'age'; op: 'eq' | 'gt' | 'lt' | 'gte' | 'lte'; value: number }
  | { type: 'partner'; shared: boolean; value: string }
  | { type: 'text'; value: string };

/** Partnership between two contacts (partners typed as a bare name link no one). */
export type PartnerLink = { contact_id: string; partner_contact_id: string | null };

type AgeOp = Extract<SearchFilter, { type: 'age' }>['op'];


export const SORT_OPTIONS: { key: SortKey; transKey: string }[] = [
  { key: 'first_name', transKey: 'sortFirstName' },
  { key: 'surname', transKey: 'sortSurname' },
  { key: 'age_desc', transKey: 'sortAgeDesc' },
  { key: 'age_asc', transKey: 'sortAgeAsc' },
  { key: 'insertion_desc', transKey: 'sortInsertionDesc' },
  { key: 'insertion_asc', transKey: 'sortInsertionAsc' },
];

export function getGenderFilterOptions(t: any): { value: GenderFilter; label: string }[] {
  return [
    { value: null, label: t.contacts.all },
    { value: 'MALE', label: t.contacts.male },
    { value: 'FEMALE', label: t.contacts.female },
    { value: 'UNSPECIFIED', label: t.contacts.noGender },
  ];
}

export function parseBirthdateToAge(birthdate?: string | null, today = new Date()): number | null {
  if (!birthdate) return null;
  const parsed = parseDate(birthdate);
  if (!parsed) return null;
  const { day: d, month: m, year: y } = parsed;

  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

export function formatFullAge(birthdate?: string | null): string | null {
  if (!birthdate) return null;
  const parsed = parseDate(birthdate);
  if (!parsed) return null;
  const { day: d, month: m, year: y } = parsed;

  const today = new Date();
  let years = today.getFullYear() - y;
  let months = today.getMonth() + 1 - m;
  let days = today.getDate() - d;

  if (days < 0) {
    months--;
    days += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
  }

  if (months < 0) {
    years--;
    months += 12;
  }

  const parts2: string[] = [];
  if (years > 0) parts2.push(`${years} ${years === 1 ? 'year' : 'years'}`);
  if (months > 0) parts2.push(`${months} ${months === 1 ? 'month' : 'months'}`);
  if (days > 0) parts2.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  return parts2.length > 0 ? parts2.join(', ') : '0 days';
}

export function parseSearchFilter(query: string): SearchFilter {
  const trimmed = query.trim();
  const m = trimmed.match(/^(?:age|edad):(>=|<=|>|<)?(\d+)$/i);

  if (m) {
    const opStr = m[1] ?? '';
    const value = parseInt(m[2], 10);
    const op = opStr === '>=' ? 'gte' : opStr === '<=' ? 'lte' : opStr === '>' ? 'gt' : opStr === '<' ? 'lt' : 'eq';
    return { type: 'age', op, value };
  }
  // pareja:ana = whoever was with Ana; compartio:ana = whoever was with one of Ana's partners
  const p = query.trimStart().match(/^(pareja|partner|compartio|compartió|shared):\s*(\S.*)$/is);
  if (p) return { type: 'partner', shared: !/^(pareja|partner)$/i.test(p[1]), value: p[2] };

  return { type: 'text', value: trimmed };
}

/**
 * Splits a text search into words. A word already followed by a space is finished, so it must
 * match a whole word ("jara " finds JARA, not JARAMILLO); the word still being typed matches a prefix or part.
 */
export function searchTokens(query: string): { text: string; whole: boolean }[] {
  const words = query.trimStart().split(/\s+/);
  const last = words.pop() ?? '';
  return [...words.map(text => ({ text, whole: true })), ...(last ? [{ text: last, whole: false }] : [])].filter(t => t.text);
}

export function getSearchChips(query: string, ageLabel = 'Age'): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  return trimmed.split('&').map(part => part.trim()).filter(Boolean).map(part => {
    const filter = parseSearchFilter(part);
    if (filter.type !== 'age') return part;

    const opLabel =
      filter.op === 'eq' ? '' :
      filter.op === 'gt' ? '>' :
      filter.op === 'lt' ? '<' :
      filter.op === 'gte' ? '≥' : '≤';

    return `${ageLabel} ${opLabel}${opLabel ? ' ' : ''}${filter.value}`;
  });
}

/** Partners of the contacts in `ids` (both directions) or, when `shared`, the partners of those partners minus `ids`. */
export function partnerIds(ids: Set<string>, links: PartnerLink[], shared = false): Set<string> {
  const partnersOf = (from: Set<string>) => {
    const out = new Set<string>();
    for (const { contact_id: a, partner_contact_id: b } of links) {
      if (!b) continue;
      if (from.has(a)) out.add(b);
      if (from.has(b)) out.add(a);
    }
    return out;
  };
  const direct = partnersOf(ids);
  if (!shared) return direct;
  const second = partnersOf(direct);
  ids.forEach(id => second.delete(id));
  return second;
}

export function applyAgeFilter(contacts: ContactListItem[], op: AgeOp, value: number): ContactListItem[] {
  return contacts.filter(contact => {
    const age = parseBirthdateToAge(contact.birthdate);
    if (age === null) return false;
    if (op === 'eq') return age === value;
    if (op === 'gt') return age > value;
    if (op === 'lt') return age < value;
    if (op === 'gte') return age >= value;
    if (op === 'lte') return age <= value;
    return false;
  });
}

/**
 * Digits to look for in stored phone numbers when a search term looks like one (3+ digits, only
 * phone punctuation). Leading zeros are dropped so 0991234567 also finds +593 99 123 4567.
 */
export function phoneSearchDigits(term: string): string | null {
  if (!/^[+\d\s().-]+$/.test(term)) return null;
  const digits = term.replace(/\D/g, '');
  if (digits.length < 3) return null;
  const significant = digits.replace(/^0+/, '');
  return significant.length >= 2 ? significant : null;
}

export function isAgeRangeActive(range: AgeRange | null | undefined): boolean {
  return range?.min != null || range?.max != null;
}

/** Keeps the contacts whose age is within the range; without a birthdate they are left out while it is on. */
export function filterContactsByAgeRange(list: ContactListItem[], range: AgeRange, today = new Date()): ContactListItem[] {
  if (!isAgeRangeActive(range)) return list;
  let lo = range.min ?? -Infinity;
  let hi = range.max ?? Infinity;
  if (lo > hi) [lo, hi] = [hi, lo];
  return list.filter(c => {
    const age = parseBirthdateToAge(c.birthdate, today);
    return age !== null && age >= lo && age <= hi;
  });
}

function createdMs(c: ContactListItem): number {
  const text = typeof c.created_at === 'string' ? c.created_at.trim() : '';
  const ms = text ? Date.parse(`${text.replace(' ', 'T')}Z`) : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

function byName(a: ContactListItem, b: ContactListItem): number {
  return (a.first_name ?? '').localeCompare(b.first_name ?? '') || (a.surname ?? '').localeCompare(b.surname ?? '');
}

export function sortContacts(list: ContactListItem[], key: SortKey): ContactListItem[] {
  return [...list].sort((a, b) => {
    if (key === 'first_name') return (a.first_name ?? '').localeCompare(b.first_name ?? '');
    if (key === 'surname') return (a.surname ?? '').localeCompare(b.surname ?? '');

    // Creation time, not last edit (same rule as the web). Contacts with no known creation time count as the oldest.
    if (key === 'insertion_desc') return createdMs(b) - createdMs(a) || byName(a, b);
    if (key === 'insertion_asc') return createdMs(a) - createdMs(b) || byName(a, b);

    const aKey = birthdateToSortKey(a.birthdate);
    const bKey = birthdateToSortKey(b.birthdate);

    if (aKey === null && bKey === null) return 0;
    if (aKey === null) return 1;
    if (bKey === null) return -1;
    return key === 'age_desc' ? aKey - bKey : bKey - aKey;
  });
}

export function filterContactsByGender(list: ContactListItem[], genderFilter: GenderFilter): ContactListItem[] {
  if (genderFilter === 'UNSPECIFIED') {
    return list.filter(contact => !contact.gender);
  }

  if (genderFilter) {
    return list.filter(contact => contact.gender === genderFilter);
  }

  return list;
}

/**
 * Filtra la lista de contactos según si poseen o no una cédula registrada.
 * `cedulaIds` es el conjunto de contact_id que tienen al menos una fila
 * en la tabla national_identity_card con doc_type = 'national_id'.
 */
export function filterContactsByCedula(
  list: ContactListItem[],
  filter: CedulaFilter,
  cedulaIds: Set<string>
): ContactListItem[] {
  if (!filter || filter.mode === 'all') return list;

  if (filter.mode === 'with') {
    return list.filter(c => cedulaIds.has(c.contact_id));
  }

  if (filter.mode === 'without') {
    return list.filter(c => !cedulaIds.has(c.contact_id));
  }

  return list;
}

// Backward-compat export
export const filterContactsByDocument = filterContactsByCedula;

/**
 * Filters contacts by whether they have at least one phone number.
 * `phoneIds` is the set of contact_id with at least one row in contact_phone.
 */
export function filterContactsByPhone(
  list: ContactListItem[],
  filter: PhoneFilter,
  phoneIds: Set<string>
): ContactListItem[] {
  if (!filter || filter.mode === 'all') return list;
  const wantsPhone = filter.mode === 'with';
  return list.filter(c => phoneIds.has(c.contact_id) === wantsPhone);
}

/** Filters by real-life relationship status; 'UNSPECIFIED' keeps contacts without one. */
export function filterContactsByRelationshipStatus(
  list: ContactListItem[],
  filter: RelationshipStatusFilter,
): ContactListItem[] {
  if (filter === 'UNSPECIFIED') return list.filter(c => !c.relationship_status);
  if (filter) return list.filter(c => c.relationship_status === filter);
  return list;
}

/**
 * Filters by children: 'with' keeps a count > 0, 'without' keeps exactly 0.
 * An unknown (null) count matches neither.
 */
export function filterContactsByChildren(list: ContactListItem[], filter: ChildrenFilter): ContactListItem[] {
  if (!filter || filter.mode === 'all') return list;
  return list.filter(c => {
    if (c.children_count === null || c.children_count === undefined) return false;
    const count = Number(c.children_count);
    return filter.mode === 'with' ? count > 0 : count === 0;
  });
}

/**
 * Filtra la lista de contactos según su vinculación con organizaciones.
 * - `orgIds`: contact_id que tienen al menos una organización vinculada.
 * - `specificOrgIds`: contact_id vinculados a la organización seleccionada
 *   (solo se usa cuando `filter.mode === 'specific'`).
 */
export function filterContactsByOrganization(
  list: ContactListItem[],
  filter: OrganizationFilter,
  orgIds: Set<string>,
  specificOrgIds: Set<string>
): ContactListItem[] {
  if (!filter || filter.mode === 'all') return list;

  if (filter.mode === 'with') {
    return list.filter(c => orgIds.has(c.contact_id));
  }

  if (filter.mode === 'without') {
    return list.filter(c => !orgIds.has(c.contact_id));
  }

  if (filter.mode === 'specific') {
    if (!filter.organizationId) return list;
    return list.filter(c => specificOrgIds.has(c.contact_id));
  }

  return list;
}

/**
 * Filtra la lista de contactos según su estado civil.
 * `status_id` viene incluido en cada contacto, por lo que no requiere consulta extra.
 */
export function filterContactsByMaritalStatus(
  list: ContactListItem[],
  filter: MaritalStatusFilter,
): ContactListItem[] {
  if (!filter || filter.mode === 'all') return list;

  if (filter.mode === 'with') {
    return list.filter(c => !!c.status_id);
  }

  if (filter.mode === 'without') {
    return list.filter(c => !c.status_id);
  }

  if (filter.mode === 'specific') {
    if (!filter.statusId) return list;
    return list.filter(c => c.status_id === filter.statusId);
  }

  return list;
}

function birthdateToSortKey(birthdate?: string | null): number | null {
  return dateSortKey(birthdate);
}
