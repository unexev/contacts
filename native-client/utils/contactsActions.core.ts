import { toIsoDate } from './dates';
import { db } from './db';
import { toUpper } from './contactUtils';
import type { CreateContactsActionsParams } from './contactsActionsShared';
import type { Contact, ContactInput, ContactsContextType } from './contactsTypes';
import { PRIMARY_CONTACT_COLUMNS } from './contactActions';
import { phoneSearchDigits, searchTokens } from './contactList';

function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function createContactsCoreActions({
    fetchContacts,
    normalizeContact,
}: CreateContactsActionsParams): Pick<
    ContactsContextType,
    'createContact' | 'getContact' | 'deleteContact' | 'updateContact' | 'searchContacts' | 'fetchContacts'
> {
    const createContact = async (data: ContactInput) => {
        try {
            const id = generateId();
            await db.runAsync(
                'INSERT INTO contact (contact_id, first_name, middle_name, surname, birthdate, gender, status_id, relationship_status, children_count, deceased, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))',
                id, toUpper(data.first_name), toUpper(data.middle_name), toUpper(data.surname), toIsoDate(data.birthdate), data.gender ?? null, data.status_id ?? null,
                data.relationship_status ?? null, data.children_count ?? null, data.deceased ? 1 : 0
            );
            return { contact_id: id, ...data };
        } catch (e) {
            console.error(e);
            return null;
        }
    };

    const getContact = async (id: string) => {
        try {
            const contact = await db.getFirstAsync<Contact>('SELECT * FROM contact WHERE contact_id = ?;', id);
            return contact ? normalizeContact(contact) : null;
        } catch (e) {
            console.error(e);
            return null;
        }
    };

    const deleteContact = async (id: string): Promise<boolean> => {
        try {
            await db.execAsync('BEGIN');
            await db.runAsync('DELETE FROM contact_relationship WHERE contact_id = ? OR related_contact_id = ?', id, id);
            await db.runAsync('DELETE FROM contact_phone WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_email WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_keyword WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_note WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_url WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM national_identity_card WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_organization WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_bank_account WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_location WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_nationality WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact_partnership WHERE contact_id = ?', id);
            await db.runAsync('DELETE FROM contact WHERE contact_id = ?', id);
            await db.execAsync('COMMIT');
            return true;
        } catch (e) {
            try { await db.execAsync('ROLLBACK'); } catch (_) {}
            console.error(e);
            return false;
        }
    };

    const updateContact = async (id: string, data: ContactInput): Promise<boolean> => {
        try {
            await db.runAsync(
                `UPDATE contact SET first_name = ?, middle_name = ?, surname = ?, birthdate = ?, gender = ?, status_id = ?,
                    relationship_status = ?, children_count = ?, deceased = ?, updated_at = datetime('now') WHERE contact_id = ?`,
                toUpper(data.first_name), toUpper(data.middle_name), toUpper(data.surname), toIsoDate(data.birthdate), data.gender ?? null, data.status_id ?? null,
                data.relationship_status ?? null, data.children_count ?? null, data.deceased ? 1 : 0, id
            );
            return true;
        } catch (e) {
            console.error(e);
            return false;
        }
    };

    const searchContacts = async (query: string): Promise<Contact[]> => {
        try {
            const tokens = searchTokens(query);
            if (tokens.length === 0) return [];

            // A finished word matches a whole word inside the field; the one being typed matches any part.
            const field = (col: string, t: { whole: boolean }) => t.whole ? `(' ' || ${col} || ' ') LIKE ?` : `${col} LIKE ?`;
            const pattern = (t: { text: string; whole: boolean }) => t.whole ? `% ${t.text.toUpperCase()} %` : `%${t.text.toUpperCase()}%`;

            // A number-like term also matches the contact's phones, compared digits only.
            const phoneDigits = "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(p.phone, ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), char(160), '')";
            const tokenConditions = tokens.map(t =>
                `(${['c.first_name', 'c.middle_name', 'c.surname', 'ck.keyword', 'o.name', 'co.achievement'].map(col => field(col, t)).join(' OR ')}
                  OR co.date LIKE ?${phoneSearchDigits(t.text)
                    ? ` OR EXISTS (SELECT 1 FROM contact_phone p WHERE p.contact_id = c.contact_id AND ${phoneDigits} LIKE ?)`
                    : ''})`
            ).join(' AND ');
            const params = tokens.flatMap(t => {
                const q = pattern(t);
                const digits = phoneSearchDigits(t.text);
                const base = [q, q, q, q, q, q, `%${t.text.toUpperCase()}%`];
                return digits ? [...base, `%${digits}%`] : base;
            });

            const matchCondition = tokens.map(t =>
                `(${field('o2.name', t)} OR ${field('co2.achievement', t)} OR co2.date LIKE ?)`
            ).join(' AND ');
            const matchParams = tokens.flatMap(t => [pattern(t), pattern(t), `%${t.text.toUpperCase()}%`]);

            const results = await db.getAllAsync<Contact>(
                `SELECT c.*, ${PRIMARY_CONTACT_COLUMNS},
                    (SELECT co2.achievement FROM contact_organization co2
                     JOIN organization o2 ON co2.organization_id = o2.organization_id
                     WHERE co2.contact_id = c.contact_id AND (${matchCondition})
                     ORDER BY co2.date DESC LIMIT 1) AS achievement,
                    (SELECT o2.name FROM contact_organization co2
                     JOIN organization o2 ON co2.organization_id = o2.organization_id
                     WHERE co2.contact_id = c.contact_id AND (${matchCondition})
                     ORDER BY co2.date DESC LIMIT 1) AS organization_name,
                    (SELECT co2.date FROM contact_organization co2
                     JOIN organization o2 ON co2.organization_id = o2.organization_id
                     WHERE co2.contact_id = c.contact_id AND (${matchCondition})
                     ORDER BY co2.date DESC LIMIT 1) AS organization_date
                 FROM contact c
                 LEFT JOIN contact_keyword ck ON c.contact_id = ck.contact_id
                 LEFT JOIN contact_organization co ON c.contact_id = co.contact_id
                 LEFT JOIN organization o ON co.organization_id = o.organization_id
                 WHERE ${tokenConditions}
                 GROUP BY c.contact_id
                 ORDER BY c.first_name ASC`,
                ...matchParams, ...matchParams, ...matchParams, ...params
            );
            return results.map(normalizeContact);
        } catch (e) {
            console.error(e);
            return [];
        }
    };

    return {
        fetchContacts,
        createContact,
        getContact,
        deleteContact,
        updateContact,
        searchContacts,
    };
}
