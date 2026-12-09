import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAgeFilter, ageFilterActive, ageFilterLabel, searchWithAge } from './ageFilter.js';
import { sanitizeView } from './viewState.js';

test('parses both ends, open ends and swapped ends', () => {
  assert.deepEqual(parseAgeFilter('23-24'), { min: 23, max: 24 });
  assert.deepEqual(parseAgeFilter('30-'), { min: 30, max: null });
  assert.deepEqual(parseAgeFilter('-23'), { min: null, max: 23 });
  assert.deepEqual(parseAgeFilter('24-23'), { min: 23, max: 24 });
  assert.deepEqual(parseAgeFilter(''), { min: null, max: null });
  assert.deepEqual(parseAgeFilter('x'), { min: null, max: null });
  assert.equal(ageFilterActive('-'), false);
});

test('labels a range, an exact age and open ends', () => {
  assert.equal(ageFilterLabel('23-24'), '23–24');
  assert.equal(ageFilterLabel('23-23'), '23');
  assert.equal(ageFilterLabel('30-'), '≥ 30');
  assert.equal(ageFilterLabel('-23'), '≤ 23');
});

test('joins the age terms to the search without changing the typed text', () => {
  assert.equal(searchWithAge('', '23-24'), 'edad:>=23&edad:<=24');
  assert.equal(searchWithAge('ana ', '23-23'), 'ana &edad:>=23&edad:<=23');
  assert.equal(searchWithAge('ana', ''), 'ana');
  assert.equal(searchWithAge('', ''), '');
});

test('the saved view keeps a valid range and drops anything else', () => {
  assert.equal(sanitizeView({ filterAge: '23-24' }).filterAge, '23-24');
  assert.equal(sanitizeView({ filterAge: 'drop table' }).filterAge, '');
  assert.equal(sanitizeView({}).filterAge, '');
});
