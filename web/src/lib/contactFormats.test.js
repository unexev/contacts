import test from 'node:test';
import assert from 'node:assert/strict';
import { toVCard, toGoogleCsv, toOutlookCsv } from './contactFormats.js';

const doc = {
  data: {
    contacts: [{ contact_id: 'a', first_name: 'Ana', middle_name: '', surname: 'Pérez; Gil', birthdate: '1990-03-07', gender: 'FEMALE' }],
    phones: [
      { contact_id: 'a', phone: '+58 412 000', label: 'Personal', is_active: true },
      { contact_id: 'a', phone: '111', label: 'Casa', is_active: false }
    ],
    emails: [{ contact_id: 'a', email: 'ana@example.com', label: 'Trabajo' }],
    notes: [{ contact_id: 'a', note: 'línea 1\nlínea, "2" ' + 'ñ'.repeat(80) }],
    keywords: [{ contact_id: 'a', keyword: 'club' }],
    identity_cards: [{ contact_id: 'a', card_number: 'SECRET-ID' }],
    bank_accounts: [{ contact_id: 'a', account_number: 'SECRET-BANK' }]
  }
};

test('vCard 4.0 escapes, folds and skips inactive numbers', () => {
  const out = toVCard(doc);
  assert.match(out, /^BEGIN:VCARD\r\nVERSION:4\.0\r\nFN:Ana Pérez\; Gil\r\nN:Pérez\; Gil;Ana;;;\r\nBDAY:19900307\r\n/);
  assert.match(out, /TEL;TYPE=cell:\+58 412 000/);
  assert.match(out, /EMAIL;TYPE=work:ana@example\.com/);
  assert.doesNotMatch(out, /111|SECRET/);
  for (const line of out.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.match(out.replace(/\r\n /g, ''), /NOTE:línea 1\\nlínea\\, "2" ñ{80}/);
});

test('Google and Outlook CSV carry the contact and leave private records out', () => {
  const google = toGoogleCsv(doc);
  assert.match(google, /^First Name,Middle Name,Last Name,Birthday,/);
  assert.match(google, /Ana,,Pérez; Gil,1990-03-07/);
  assert.match(google, /Mobile,\+58 412 000/);
  const outlook = toOutlookCsv(doc);
  assert.match(outlook, /3\/7\/1990/);
  assert.match(outlook, /""2""/);
  assert.doesNotMatch(google + outlook, /SECRET/);
});

test('formula-looking cells are neutralised', () => {
  const out = toOutlookCsv({ data: { contacts: [{ contact_id: 'x', first_name: '=1+1', surname: 'b' }] } });
  assert.match(out, /\r\n'=1\+1,/);
});
