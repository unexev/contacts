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

/** Current partnerships (no end date) that started in a month, by day (parameter: month as 'MM'). */
export const ANNIVERSARIES_SQL = `
  SELECT p.contact_id, c.first_name, c.surname, p.partner_name, p.start_date
  FROM contact_partnership p
  JOIN contact c ON c.contact_id = p.contact_id
  WHERE (p.end_date IS NULL OR p.end_date = '')
    AND p.start_date LIKE '____-__-__' AND substr(p.start_date, 6, 2) = ?
  ORDER BY substr(p.start_date, 9, 2), p.id`;
