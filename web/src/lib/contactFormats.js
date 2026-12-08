// Converts the export document of /api/export into files other address books can import.
// Pure (no browser APIs) so it runs under `node --test`.
// Identity documents and bank accounts are left out on purpose: they do not belong in a file
// that gets handed to a third-party service.

const text = (v) => String(v ?? '').trim();

function groupBy(rows, key = 'contact_id') {
  const map = new Map();
  for (const row of rows ?? []) {
    if (!map.has(row[key])) map.set(row[key], []);
    map.get(row[key]).push(row);
  }
  return map;
}

/** One object per contact with everything that hangs off it. */
export function contactsOf(doc) {
  const d = doc?.data ?? {};
  const [phones, emails, urls, notes, keywords, orgs, locations] = [
    d.phones, d.emails, d.urls, d.notes, d.keywords, d.contact_organizations, d.locations
  ].map((rows) => groupBy(rows));
  const orgNames = new Map((d.organizations ?? []).map((o) => [o.organization_id, o.name]));
  return (d.contacts ?? []).map((c) => {
    const get = (m) => m.get(c.contact_id) ?? [];
    return {
      first: text(c.first_name),
      middle: text(c.middle_name),
      last: text(c.surname),
      birthday: parseDate(c.birthdate),
      gender: c.gender === 'MALE' ? 'M' : c.gender === 'FEMALE' ? 'F' : '',
      // Numbers no longer in use would look current in the other address book.
      phones: get(phones).filter((p) => p.is_active !== false && text(p.phone))
        .map((p) => ({ value: text(p.phone), kind: kindOf(p.label), label: text(p.label) })),
      emails: get(emails).filter((e) => text(e.email))
        .map((e) => ({ value: text(e.email), kind: kindOf(e.label), label: text(e.label) })),
      urls: get(urls).filter((u) => text(u.url)).map((u) => ({ value: text(u.url), label: text(u.label) })),
      notes: get(notes).map((n) => text(n.note)).filter(Boolean),
      keywords: get(keywords).map((k) => text(k.keyword)).filter(Boolean),
      orgs: get(orgs).map((o) => ({
        name: text(o.organization_name) || text(orgNames.get(o.organization_id)),
        title: text(o.achievement)
      })).filter((o) => o.name),
      addresses: get(locations).map((l) => ({
        kind: kindOf(l.location_type), label: text(l.location_type), street: text(l.address), city: text(l.city),
        region: text(l.region), postal: text(l.postal_code), country: text(l.country)
      })).filter((a) => a.street || a.city || a.region || a.postal || a.country)
    };
  });
}

function kindOf(label) {
  const l = text(label).toLowerCase();
  if (/^(trabajo|work|oficina|office|business)/.test(l)) return 'work';
  if (/^(casa|home|hogar)/.test(l)) return 'home';
  if (/^(personal|celular|cell|mobile|m[oó]vil)/.test(l)) return 'cell';
  return 'other';
}

/** Accepts YYYY-MM-DD and DD/MM/YYYY; anything else is not exported. */
function parseDate(value) {
  const v = text(value);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return { y: m[1], m: m[2], d: m[3] };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  return m ? { y: m[3], m: m[2].padStart(2, '0'), d: m[1].padStart(2, '0') } : null;
}

const fullName = (c) => [c.first, c.middle, c.last].filter(Boolean).join(' ');

// ── vCard 4.0 (RFC 6350) ──────────────────────────────────────

const escapeValue = (v) => v.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;');

// Lines are limited to 75 octets; continuations start with a space and never split a character.
function fold(line) {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += bytes;
  }
  return out;
}

export function toVCard(doc) {
  return contactsOf(doc).map((c) => {
    const lines = ['BEGIN:VCARD', 'VERSION:4.0'];
    const add = (name, value) => lines.push(`${name}:${value}`);
    const type = (kind) => (kind === 'other' ? '' : `;TYPE=${kind}`);
    // ADR and EMAIL have no "cell" type.
    const place = (kind) => (kind === 'work' || kind === 'home' ? `;TYPE=${kind}` : '');
    add('FN', escapeValue(fullName(c) || c.emails[0]?.value || c.phones[0]?.value || '?'));
    add('N', [c.last, c.first, c.middle, '', ''].map(escapeValue).join(';'));
    if (c.birthday) add('BDAY', `${c.birthday.y}${c.birthday.m}${c.birthday.d}`);
    if (c.gender) add('GENDER', c.gender);
    for (const p of c.phones) add(`TEL${type(p.kind)}`, escapeValue(p.value));
    for (const e of c.emails) add(`EMAIL${place(e.kind)}`, escapeValue(e.value));
    for (const u of c.urls) add('URL', u.value.replace(/[\r\n]/g, ''));
    for (const a of c.addresses) add(`ADR${place(a.kind)}`, ['', '', a.street, a.city, a.region, a.postal, a.country].map(escapeValue).join(';'));
    for (const o of c.orgs) {
      add('ORG', escapeValue(o.name));
      if (o.title) add('TITLE', escapeValue(o.title));
    }
    if (c.keywords.length) add('CATEGORIES', c.keywords.map(escapeValue).join(','));
    for (const n of c.notes) add('NOTE', escapeValue(n));
    lines.push('END:VCARD');
    return lines.map(fold).join('\r\n') + '\r\n';
  }).join('');
}

// ── CSV ───────────────────────────────────────────────────────

function csvCell(value) {
  let v = String(value ?? '');
  // Spreadsheets run cells starting with these as formulas. "+" stays: phone numbers use it.
  if (/^[=@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const csv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/** Column layout of Google Contacts; repeated fields get as many numbered columns as needed. */
export function toGoogleCsv(doc) {
  const list = contactsOf(doc);
  const most = (key) => Math.max(1, ...list.map((c) => c[key].length));
  const columns = [
    ['First Name', (c) => c.first],
    ['Middle Name', (c) => c.middle],
    ['Last Name', (c) => c.last],
    ['Birthday', (c) => (c.birthday ? `${c.birthday.y}-${c.birthday.m}-${c.birthday.d}` : '')],
    ['Organization Name', (c) => c.orgs[0]?.name],
    ['Organization Title', (c) => c.orgs[0]?.title],
    ['Notes', (c) => c.notes.join('\n\n')],
    ['Labels', (c) => ['* myContacts', ...c.keywords].join(' ::: ')]
  ];
  const repeat = (key, prefix, fields) => {
    for (let i = 0; i < most(key); i++) {
      for (const [suffix, read] of fields) {
        columns.push([`${prefix} ${i + 1} - ${suffix}`, (c) => (c[key][i] ? read(c[key][i]) : '')]);
      }
    }
  };
  const googleLabel = { cell: 'Mobile', work: 'Work', home: 'Home', other: 'Other' };
  const labelled = [['Label', (x) => googleLabel[x.kind]], ['Value', (x) => x.value]];
  repeat('emails', 'E-mail', labelled);
  repeat('phones', 'Phone', labelled);
  repeat('addresses', 'Address', [
    ['Label', (a) => googleLabel[a.kind]], ['Street', (a) => a.street], ['City', (a) => a.city],
    ['Region', (a) => a.region], ['Postal Code', (a) => a.postal], ['Country', (a) => a.country]
  ]);
  repeat('urls', 'Website', [['Label', (u) => u.label], ['Value', (u) => u.value]]);
  return csv([columns.map(([name]) => name), ...list.map((c) => columns.map(([, read]) => read(c)))]);
}

/** Column layout of Outlook's CSV import, which has a fixed number of slots per field. */
export function toOutlookCsv(doc) {
  const header = [
    'First Name', 'Middle Name', 'Last Name', 'Company', 'Job Title',
    'E-mail Address', 'E-mail 2 Address', 'E-mail 3 Address',
    'Mobile Phone', 'Home Phone', 'Business Phone', 'Other Phone',
    'Home Street', 'Home City', 'Home State', 'Home Postal Code', 'Home Country/Region',
    'Business Street', 'Business City', 'Business State', 'Business Postal Code', 'Business Country/Region',
    'Web Page', 'Birthday', 'Categories', 'Notes'
  ];
  const rows = contactsOf(doc).map((c) => {
    const slots = { cell: '', home: '', work: '', other: '' };
    const extra = [];
    for (const p of c.phones) {
      const slot = [p.kind, 'cell', 'other', 'home', 'work'].find((k) => !slots[k]);
      if (slot) slots[slot] = p.value;
      else extra.push(`Tel: ${p.value}`);
    }
    for (const e of c.emails.slice(3)) extra.push(`E-mail: ${e.value}`);
    for (const u of c.urls.slice(1)) extra.push(`Web: ${u.value}`);
    const work = c.addresses.find((a) => a.kind === 'work');
    const home = c.addresses.find((a) => a !== work);
    const address = (a) => [a?.street, a?.city, a?.region, a?.postal, a?.country];
    for (const a of c.addresses.filter((x) => x !== work && x !== home)) extra.push(address(a).filter(Boolean).join(', '));
    return [
      c.first, c.middle, c.last, c.orgs[0]?.name, c.orgs[0]?.title,
      c.emails[0]?.value, c.emails[1]?.value, c.emails[2]?.value,
      slots.cell, slots.home, slots.work, slots.other,
      ...address(home), ...address(work),
      c.urls[0]?.value,
      c.birthday ? `${Number(c.birthday.m)}/${Number(c.birthday.d)}/${c.birthday.y}` : '',
      c.keywords.join(';'),
      [...c.notes, ...extra].join('\n')
    ];
  });
  return csv([header, ...rows]);
}

const BOM = '\uFEFF'; // Outlook reads accents wrong without it.

export const EXPORT_FORMATS = {
  json: { ext: 'json', mime: 'application/json', suffix: 'export', build: (doc) => JSON.stringify(doc, null, 2) },
  vcard: { ext: 'vcf', mime: 'text/vcard', suffix: 'vcard', build: toVCard },
  google: { ext: 'csv', mime: 'text/csv', suffix: 'google', build: toGoogleCsv },
  outlook: { ext: 'csv', mime: 'text/csv', suffix: 'outlook', build: (doc) => BOM + toOutlookCsv(doc) }
};
