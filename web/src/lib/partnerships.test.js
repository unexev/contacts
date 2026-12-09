import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partnershipSummary, anniversaryDay, sortPartnerships } from './partnerships.js';

const day = (y, m, d) => new Date(y, m - 1, d);

test('a current partner counts completed years and has an anniversary', () => {
  assert.deepEqual(
    partnershipSummary({ start_date: '2019-03-12', end_date: null }, day(2026, 3, 11)),
    { current: true, years: 6, anniversary: { month: 3, day: 12 } },
  );
  assert.equal(partnershipSummary({ start_date: '2019-03-12' }, day(2026, 3, 12)).years, 7);
});

test('an ended partnership counts years up to its end and has no anniversary', () => {
  assert.deepEqual(
    partnershipSummary({ start_date: '2015-06-01', end_date: '2018-05-31' }, day(2026, 1, 1)),
    { current: false, years: 2, anniversary: null },
  );
});

test('a start in the future never gives negative years', () => {
  assert.equal(partnershipSummary({ start_date: '2030-01-01' }, day(2026, 1, 1)).years, 0);
  assert.equal(partnershipSummary({ start_date: '2026-01-01' }, day(2026, 1, 1)).years, 0);
});

test('without a start date there are no years and no anniversary', () => {
  assert.deepEqual(partnershipSummary({}, day(2026, 1, 1)), { current: true, years: null, anniversary: null });
  assert.deepEqual(partnershipSummary({ start_date: 'garbage' }, day(2026, 1, 1)), { current: true, years: null, anniversary: null });
});

test('a 29 February start is celebrated on the 28th in non-leap years', () => {
  assert.equal(anniversaryDay('2020-02-29', 2025), 28);
  assert.equal(anniversaryDay('2020-02-29', 2028), 29);
  assert.equal(anniversaryDay('2019-03-12', 2030), 12);
  assert.equal(anniversaryDay('', 2030), null);
});

test('partnerships sort current first, then newest start, undated last', () => {
  const list = [
    { n: 'old', start_date: '2015-01-01', end_date: '2018-01-01' },
    { n: 'undated', end_date: '2000-01-01' },
    { n: 'recent', start_date: '2020-01-01', end_date: '2020-06-01' },
    { n: 'current', start_date: '2019-03-12' },
  ];
  assert.deepEqual(sortPartnerships(list).map((p) => p.n), ['current', 'recent', 'old', 'undated']);
  assert.equal(list[0].n, 'old', 'input is not mutated');
});
