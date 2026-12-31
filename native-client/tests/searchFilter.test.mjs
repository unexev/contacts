import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSearchFilter, getSearchChips, filterContactsByPhone,
  filterContactsByRelationshipStatus, filterContactsByChildren, partnerIds,
} from '../utils/contactList.ts';

test('parseSearchFilter reads the age keyword in English and Spanish', () => {
  assert.deepEqual(parseSearchFilter('age:23'), { type: 'age', op: 'eq', value: 23 });
  assert.deepEqual(parseSearchFilter('edad:23'), { type: 'age', op: 'eq', value: 23 });
  assert.deepEqual(parseSearchFilter('EDAD:>=18'), { type: 'age', op: 'gte', value: 18 });
  assert.deepEqual(parseSearchFilter('age:<65'), { type: 'age', op: 'lt', value: 65 });
});

test('parseSearchFilter keeps everything else as text', () => {
  assert.deepEqual(parseSearchFilter('ana'), { type: 'text', value: 'ana' });
  assert.deepEqual(parseSearchFilter('edad:'), { type: 'text', value: 'edad:' });
  assert.deepEqual(parseSearchFilter('  maria  '), { type: 'text', value: 'maria' });
});

test('getSearchChips labels age filters with the provided word', () => {
  assert.deepEqual(getSearchChips('edad:>30 & ana', 'Edad'), ['Edad > 30', 'ana']);
  assert.deepEqual(getSearchChips('age:<=40', 'Age'), ['Age ≤ 40']);
  assert.deepEqual(getSearchChips('age:23', 'Age'), ['Age 23']);
});

test('getSearchChips defaults to the English label', () => {
  assert.deepEqual(getSearchChips('age:>=18'), ['Age ≥ 18']);
});

test('getSearchChips ignores empty queries and empty parts', () => {
  assert.deepEqual(getSearchChips('   '), []);
  assert.deepEqual(getSearchChips('ana & & luis'), ['ana', 'luis']);
});

test('filterContactsByPhone keeps contacts by phone presence', () => {
  const list = [
    { contact_id: 'a', first_name: 'Ana', surname: 'Diaz' },
    { contact_id: 'b', first_name: 'Beto', surname: 'Paz' },
  ];
  const phoneIds = new Set(['a']);

  assert.deepEqual(filterContactsByPhone(list, { mode: 'all' }, phoneIds), list);
  assert.deepEqual(filterContactsByPhone(list, { mode: 'with' }, phoneIds).map(c => c.contact_id), ['a']);
  assert.deepEqual(filterContactsByPhone(list, { mode: 'without' }, phoneIds).map(c => c.contact_id), ['b']);
});

const familyList = [
  { contact_id: 'a', first_name: 'Ana', surname: 'Diaz', relationship_status: 'SINGLE', children_count: 2 },
  { contact_id: 'b', first_name: 'Beto', surname: 'Paz', relationship_status: 'PARTNERED', children_count: 0 },
  { contact_id: 'c', first_name: 'Carla', surname: 'Rios', relationship_status: 'COHABITING', children_count: null },
  { contact_id: 'd', first_name: 'Dani', surname: 'Sol', relationship_status: null },
];
const ids = list => list.map(c => c.contact_id);

test('filterContactsByRelationshipStatus keeps each value and treats null as unspecified', () => {
  assert.deepEqual(filterContactsByRelationshipStatus(familyList, null), familyList);
  assert.deepEqual(ids(filterContactsByRelationshipStatus(familyList, 'SINGLE')), ['a']);
  assert.deepEqual(ids(filterContactsByRelationshipStatus(familyList, 'PARTNERED')), ['b']);
  assert.deepEqual(ids(filterContactsByRelationshipStatus(familyList, 'COHABITING')), ['c']);
  assert.deepEqual(ids(filterContactsByRelationshipStatus(familyList, 'UNSPECIFIED')), ['d']);
});

test('filterContactsByChildren splits by count and unknown matches neither side', () => {
  assert.deepEqual(filterContactsByChildren(familyList, { mode: 'all' }), familyList);
  assert.deepEqual(ids(filterContactsByChildren(familyList, { mode: 'with' })), ['a']);
  assert.deepEqual(ids(filterContactsByChildren(familyList, { mode: 'without' })), ['b']);
});

test('phoneSearchDigits turns a number-like term into comparable digits', async () => {
  const { phoneSearchDigits } = await import('../utils/contactList.ts');
  assert.equal(phoneSearchDigits('0991234567'), '991234567');
  assert.equal(phoneSearchDigits('+593 99'), '59399');
  assert.equal(phoneSearchDigits('(099)-123'), '99123');
  assert.equal(phoneSearchDigits('123'), '123');
  assert.equal(phoneSearchDigits('12'), null);
  assert.equal(phoneSearchDigits('ana'), null);
  assert.equal(phoneSearchDigits('ana123'), null);
  assert.equal(phoneSearchDigits('000'), null);
});

test('searchTokens marks words followed by a space as whole words', async () => {
  const { searchTokens } = await import('../utils/contactList.ts');
  assert.deepEqual(searchTokens('jara'), [{ text: 'jara', whole: false }]);
  assert.deepEqual(searchTokens('jara '), [{ text: 'jara', whole: true }]);
  assert.deepEqual(searchTokens('  ana  jara'), [{ text: 'ana', whole: true }, { text: 'jara', whole: false }]);
  assert.deepEqual(searchTokens('   '), []);
});

test('parseSearchFilter reads partner filters', () => {
  assert.deepEqual(parseSearchFilter('pareja:juan'), { type: 'partner', shared: false, value: 'juan' });
  assert.deepEqual(parseSearchFilter('compartió: ana lo '), { type: 'partner', shared: true, value: 'ana lo ' });
  assert.deepEqual(parseSearchFilter('pareja:'), { type: 'text', value: 'pareja:' });
  assert.deepEqual(getSearchChips('pareja:juan & edad:30', 'Edad'), ['pareja:juan', 'Edad 30']);
});

test('partnerIds follows partnerships both ways and one step further when shared', () => {
  // Juan was with Ana and Maria (written on Maria's side); Ana also with Pedro; Luis only with a name
  const links = [
    { contact_id: 'ana', partner_contact_id: 'juan' },
    { contact_id: 'maria', partner_contact_id: 'juan' },
    { contact_id: 'ana', partner_contact_id: 'pedro' },
    { contact_id: 'luis', partner_contact_id: null },
  ];
  const sorted = (s) => [...s].sort();
  assert.deepEqual(sorted(partnerIds(new Set(['juan']), links)), ['ana', 'maria']);
  assert.deepEqual(sorted(partnerIds(new Set(['ana']), links, true)), ['maria']);
  assert.deepEqual(sorted(partnerIds(new Set(['juan']), links, true)), ['pedro']);
  assert.deepEqual(sorted(partnerIds(new Set(['luis']), links)), []);
});
