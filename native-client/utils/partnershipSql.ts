/** SQL for a contact's partnerships, kept apart from the db adapter so tests can run it under `node --test`. */

/** Rows of one contact (parameter: contact_id). The link is dropped when the linked contact no longer exists. */
export const LIST_PARTNERSHIPS_SQL = `
  SELECT p.id, p.contact_id, p.partner_name,
         CASE WHEN c.contact_id IS NOT NULL THEN p.partner_contact_id END AS partner_contact_id,
         p.start_date, p.end_date, p.notes
  FROM contact_partnership p
  LEFT JOIN contact c ON c.contact_id = p.partner_contact_id
  WHERE p.contact_id = ?
  ORDER BY p.id ASC`;
