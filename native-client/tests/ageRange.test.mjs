import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterContactsByAgeRange, isAgeRangeActive } from '../utils/contactList.ts';
import { DEFAULT_VIEW, sanitizeView, parseView, serializeView } from '../utils/viewState.ts';

const today = new Date(2026, 11, 8); // 8 Dec 2026
const people = [
  { contact_id: 'a', first_name: 'A', birthdate: '2003-12-08' }, // 23 today
  { contact_id: 'b', first_name: 'B', birthdate: '2003-12-09' }, // 22, turns 23 tomorrow
  { contact_id: 'c', first_name: 'C', birthdate: '2002-01-15' }, // 24
  { contact_id: 'd', first_name: 'D', birthdate: '1990-05-01' }, // 36
  { contact_id: 'e', first_name: 'E', birthdate: null },
];
const ids = (list) => list.map(c => c.contact_id);

test('a range keeps the ages inside it, both ends included', () => {
  assert.deepEqual(ids(filterContactsByAgeRange(people, { min: 23, max: 24 }, today)), ['a', 'c']);
});

test('the same number on both ends is an exact age', () => {
  assert.deepEqual(ids(filterContactsByAgeRange(people, { min: 22, max: 22 }, today)), ['b']);
});

test('an open end means "or more" / "or less"', () => {
  assert.deepEqual(ids(filterContactsByAgeRange(people, { min: 30 }, today)), ['d']);
  assert.deepEqual(ids(filterContactsByAgeRange(people, { max: 23 }, today)), ['a', 'b']);
});

test('ends given in the wrong order still work', () => {
  assert.deepEqual(ids(filterContactsByAgeRange(people, { min: 24, max: 23 }, today)), ['a', 'c']);
});

test('no bounds is no filter, and contacts without birthdate stay', () => {
  assert.equal(isAgeRangeActive({}), false);
  assert.equal(isAgeRangeActive(null), false);
  assert.deepEqual(ids(filterContactsByAgeRange(people, {}, today)), ['a', 'b', 'c', 'd', 'e']);
});

test('the age range is remembered and bad values are dropped', () => {
  const v = { ...DEFAULT_VIEW, ageRange: { min: 23, max: 24 } };
  assert.deepEqual(parseView(serializeView(v)).ageRange, { min: 23, max: 24 });
  assert.deepEqual(sanitizeView({ ageRange: { min: -3, max: 'x' } }).ageRange, {});
  assert.deepEqual(sanitizeView({ ageRange: { min: 500 } }).ageRange, {});
  assert.deepEqual(sanitizeView({}).ageRange, {});
});
