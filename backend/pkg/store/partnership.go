package store

import (
	"context"
	"time"

	"contacts/pkg/model"
)

// partnerColumns reads a partnership; the link is dropped when the linked
// contact no longer exists, so the name stays and the link disappears.
const partnerColumns = `p.user_id, p.contact_id, p.partnership_id, p.partner_name,
	CASE WHEN c.contact_id IS NOT NULL AND COALESCE(c.deleted, 0) = 0 THEN p.partner_contact_id END,
	p.start_date, p.end_date, p.notes`

const partnerFrom = ` FROM contact_partnerships p
	LEFT JOIN contacts c ON c.user_id = p.user_id AND c.contact_id = p.partner_contact_id`

func (s *Store) ListPartnerships(userID, contactID string, limit, offset int) ([]model.ContactPartnership, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		if err := s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_partnerships WHERE user_id = $1 AND contact_id = $2 AND COALESCE(deleted, 0) = 0`,
			userID, contactID).Scan(&total); err != nil {
			return nil, 0, err
		}
	}
	rows, err := s.pool.Query(ctx,
		`SELECT `+partnerColumns+partnerFrom+`
		 WHERE p.user_id = $1 AND p.contact_id = $2 AND COALESCE(p.deleted, 0) = 0
		 ORDER BY (p.end_date IS NULL) DESC, p.start_date DESC NULLS LAST, p.partnership_id
		 LIMIT $3 OFFSET $4`, userID, contactID, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := []model.ContactPartnership{}
	for rows.Next() {
		var p model.ContactPartnership
		if err := rows.Scan(&p.UserID, &p.ContactID, &p.PartnershipID, &p.PartnerName,
			&p.PartnerContactID, &p.StartDate, &p.EndDate, &p.Notes); err != nil {
			return nil, 0, err
		}
		items = append(items, p)
	}
	return items, total, rows.Err()
}

func (s *Store) CreatePartnership(userID, contactID string, p model.ContactPartnership) (model.ContactPartnership, error) {
	p.UserID, p.ContactID = userID, contactID
	if p.PartnershipID == "" {
		p.PartnershipID = genID("par")
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_partnerships (user_id, partnership_id, contact_id, partner_name, partner_contact_id, start_date, end_date, notes, updated_at, deleted)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0)`,
		p.UserID, p.PartnershipID, p.ContactID, p.PartnerName, p.PartnerContactID, p.StartDate, p.EndDate, p.Notes, time.Now().UnixMilli())
	return p, err
}

func (s *Store) UpdatePartnership(userID, contactID string, p model.ContactPartnership) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_partnerships SET partner_name=$4, partner_contact_id=$5, start_date=$6, end_date=$7, notes=$8, updated_at=$9
		 WHERE user_id=$1 AND contact_id=$2 AND partnership_id=$3 AND COALESCE(deleted, 0) = 0`,
		userID, contactID, p.PartnershipID, p.PartnerName, p.PartnerContactID, p.StartDate, p.EndDate, p.Notes, time.Now().UnixMilli())
	return err
}

// DeletePartnership tombstones the row so devices that sync learn about it.
func (s *Store) DeletePartnership(userID, contactID, partnershipID string) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_partnerships SET deleted = 1, updated_at = $4 WHERE user_id=$1 AND contact_id=$2 AND partnership_id=$3`,
		userID, contactID, partnershipID, time.Now().UnixMilli())
	return err
}

// ListAnniversaries returns the current partnerships (no end date) that started
// in the given month, for live contacts, ordered by day.
func (s *Store) ListAnniversaries(userID string, month int) ([]model.Anniversary, error) {
	rows, err := s.pool.Query(context.Background(),
		`SELECT p.contact_id, TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.surname, '')), p.partner_name, p.start_date
		 FROM contact_partnerships p
		 JOIN contacts c ON c.user_id = p.user_id AND c.contact_id = p.contact_id AND COALESCE(c.deleted, 0) = 0
		 WHERE p.user_id = $1 AND COALESCE(p.deleted, 0) = 0 AND p.end_date IS NULL
		   AND p.start_date ~ '^\d{4}-\d{2}-\d{2}$' AND substring(p.start_date from 6 for 2) = lpad($2::int::text, 2, '0')
		 ORDER BY substring(p.start_date from 9 for 2), p.partnership_id`, userID, month)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []model.Anniversary{}
	for rows.Next() {
		var a model.Anniversary
		if err := rows.Scan(&a.ContactID, &a.ContactName, &a.PartnerName, &a.StartDate); err != nil {
			return nil, err
		}
		items = append(items, a)
	}
	return items, rows.Err()
}
