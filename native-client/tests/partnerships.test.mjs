import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partnershipSummary, anniversaryDay, sortPartnerships, validatePartnershipInput } from '../utils/partnerships.ts';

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

test('without a valid start date there are no years and no anniversary', () => {
  assert.deepEqual(partnershipSummary({}, day(2026, 1, 1)), { current: true, years: null, anniversary: null });
  assert.deepEqual(partnershipSummary({ start_date: 'garbage' }, day(2026, 1, 1)), { current: true, years: null, anniversary: null });
});

test('a 29 February start is celebrated on the 28th in non-leap years', () => {
  assert.equal(anniversaryDay('2020-02-29', 2025), 28);
  assert.equal(anniversaryDay('2020-02-29', 2028), 29);
  assert.equal(anniversaryDay('2019-03-12', 2030), 12);
  assert.equal(anniversaryDay('', 2030), null);
  assert.equal(partnershipSummary({ start_date: '2020-02-29' }, day(2025, 2, 28)).years, 5);
});

test('partnerships sort current first, then newest start, undated last, without mutating', () => {
  const list = [
    { n: 'old', start_date: '2015-01-01', end_date: '2018-01-01' },
    { n: 'undated', end_date: '2000-01-01' },
    { n: 'recent', start_date: '2020-01-01', end_date: '2020-06-01' },
    { n: 'current', start_date: '2019-03-12' },
  ];
  assert.deepEqual(sortPartnerships(list).map((p) => p.n), ['current', 'recent', 'old', 'undated']);
  assert.equal(list[0].n, 'old');
});

test('validatePartnershipInput needs a name and sane dates, and trims', () => {
  assert.deepEqual(validatePartnershipInput({ name: '  ' }), { ok: false, error: 'name' });
  assert.deepEqual(validatePartnershipInput({ name: 'Ana', start: '2019-03-12', end: '2018-01-01' }), { ok: false, error: 'dateOrder' });
  assert.deepEqual(validatePartnershipInput({ name: 'Ana', start: '2019-13-40' }), { ok: false, error: 'date' });
  assert.deepEqual(validatePartnershipInput({ name: 'Ana', end: 'x' }), { ok: false, error: 'date' });
  assert.deepEqual(
    validatePartnershipInput({ name: '  Laura  ', start: '12/03/2019', end: '' }),
    { ok: true, value: { name: 'Laura', start: '2019-03-12', end: null } },
  );
  assert.deepEqual(
    validatePartnershipInput({ name: 'Ana', start: '2019-03-12', end: '2019-03-12' }),
    { ok: true, value: { name: 'Ana', start: '2019-03-12', end: '2019-03-12' } },
  );
});

import initSqlJs from 'sql.js';
import schema from '../utils/dbSchema.js';
import { LIST_PARTNERSHIPS_SQL } from '../utils/partnershipSql.ts';

test('the list query keeps the name but drops the link when the linked contact is gone', async () => {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(schema.createTablesSql);
  raw.run("INSERT INTO contact (contact_id, first_name, surname) VALUES ('c1', 'A', 'B'), ('c2', 'Laura', 'P')");
  raw.run("INSERT INTO contact_partnership (contact_id, partner_name, partner_contact_id, start_date) VALUES ('c1', 'Laura', 'c2', '2019-03-12'), ('c1', 'Camila', NULL, '2015-06-01')");
  const list = () => {
    const stmt = raw.prepare(LIST_PARTNERSHIPS_SQL);
    stmt.bind(['c1']);
    const out = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    stmt.free();
    return out;
  };
  assert.deepEqual(list().map((r) => [r.partner_name, r.partner_contact_id]), [['Laura', 'c2'], ['Camila', null]]);
  raw.run("DELETE FROM contact WHERE contact_id = 'c2'");
  assert.deepEqual(list().map((r) => [r.partner_name, r.partner_contact_id]), [['Laura', null], ['Camila', null]]);
});

import { ANNIVERSARIES_SQL } from '../utils/partnershipSql.ts';

test('the anniversaries query returns current partnerships that started in the month, by day', async () => {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(schema.createTablesSql);
  raw.run("INSERT INTO contact (contact_id, first_name, surname) VALUES ('c1', 'Ana', 'Test'), ('c2', 'Eva', 'Gil')");
  raw.run(`INSERT INTO contact_partnership (contact_id, partner_name, start_date, end_date) VALUES
    ('c1', 'Laura', '2019-03-12', NULL),
    ('c2', 'Mario', '2021-03-02', NULL),
    ('c1', 'Camila', '2010-03-05', '2012-01-01'),
    ('c1', 'Otro mes', '2019-04-12', NULL),
    ('c1', 'Sin fecha', NULL, NULL)`);
  const stmt = raw.prepare(ANNIVERSARIES_SQL);
  stmt.bind(['03']);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  assert.deepEqual(rows.map((r) => [r.first_name, r.surname, r.partner_name, r.start_date]),
    [['Eva', 'Gil', 'Mario', '2021-03-02'], ['Ana', 'Test', 'Laura', '2019-03-12']]);
});
