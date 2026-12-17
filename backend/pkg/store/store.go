package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"contacts/pkg/achievements"
	"contacts/pkg/model"
	"contacts/pkg/orgscope"
)

type Store struct {
	pool *pgxpool.Pool
	// skipCount makes the List* methods skip their COUNT(*) query and
	// return total = 0. Only set on the copy returned by withoutCount.
	skipCount bool
}

func New(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// withoutCount returns a view of the store whose List* methods skip the
// COUNT(*) round-trip, for callers that discard the total.
func (s *Store) withoutCount() *Store {
	return &Store{pool: s.pool, skipCount: true}
}

func genID(prefix string) string {
	b := make([]byte, 8)
	rand.Read(b)
	return fmt.Sprintf("%s_%08x%08x", prefix, b[:4], b[4:])
}

func clampLimit(limit int) int {
	if limit <= 0 {
		return 50
	}
	if limit > 100 {
		return 100
	}
	return limit
}

// ──────────────────────────── Auth ────────────────────────────

// Register creates the user. The email must already be normalized; it returns
// ErrEmailTaken when another account uses it in any letter case.
func (s *Store) Register(email, name, passwordHash string) (model.User, error) {
	u := model.User{
		UserID: genID("usr"),
		Email:  email,
		Name:   name,
		Role:   "user",
		Status: "active",
	}
	tag, err := s.pool.Exec(context.Background(),
		`INSERT INTO app_users (user_id, email, name, password_hash, role, status)
		 SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text
		  WHERE NOT EXISTS (SELECT 1 FROM app_users WHERE lower(email) = lower($2::text))`,
		u.UserID, u.Email, u.Name, passwordHash, u.Role, u.Status,
	)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return u, ErrEmailTaken
	}
	if err == nil && tag.RowsAffected() == 0 {
		return u, ErrEmailTaken
	}
	return u, err
}

func (s *Store) GetUserByEmail(email string) (model.User, error) {
	var u model.User
	err := s.pool.QueryRow(context.Background(),
		`SELECT user_id, email, name, role, status FROM app_users WHERE email = $1`, email,
	).Scan(&u.UserID, &u.Email, &u.Name, &u.Role, &u.Status)
	return u, err
}

// GetUserByEmailWithHash matches the email case-insensitively and returns
// pgx.ErrNoRows when it is unknown. Only transient errors are retried.
func (s *Store) GetUserByEmailWithHash(email string) (model.User, string, error) {
	ctx := context.Background()
	var u model.User
	var hash string
	var err error

	for attempt := 0; attempt < 3; attempt++ {
		err = s.pool.QueryRow(ctx,
			`SELECT user_id, email, name, role, status, password_hash FROM app_users
			  WHERE lower(email) = lower($1) ORDER BY created_at, user_id LIMIT 1`, email,
		).Scan(&u.UserID, &u.Email, &u.Name, &u.Role, &u.Status, &hash)
		if err == nil || errors.Is(err, pgx.ErrNoRows) {
			return u, hash, err
		}
		time.Sleep(time.Duration(100*(attempt+1)) * time.Millisecond)
	}
	return u, hash, err
}

// UserState reports whether the account still exists and, if so, whether its
// email is verified.
func (s *Store) UserState(userID string) (exists, verified bool, err error) {
	err = s.pool.QueryRow(context.Background(),
		`SELECT email_verified FROM app_users WHERE user_id = $1`, userID).Scan(&verified)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, false, nil
	}
	if err != nil {
		return false, false, err
	}
	return true, verified, nil
}

func (s *Store) GetUserByID(userID string) (model.User, error) {
	var u model.User
	err := s.pool.QueryRow(context.Background(),
		`SELECT user_id, email, name, role, status FROM app_users WHERE user_id = $1`, userID,
	).Scan(&u.UserID, &u.Email, &u.Name, &u.Role, &u.Status)
	return u, err
}

// ──────────────────────────── Contacts ────────────────────────

func (s *Store) ListContacts(userID, search, gender string, hasBirthday, hasIDCard, hasOrganization, hasMaritalStatus, hasPhone *bool, relationshipStatus string, hasChildren *bool, statusID string, limit, offset int, organizationID ...string) ([]model.Contact, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}

	where := []string{"c.user_id = $1", "c.deleted = 0"}
	args := []any{userID}
	argIdx := 2

	if search != "" {
		clauses, searchArgs, next := searchConditions(search, time.Now(), argIdx)
		where = append(where, clauses...)
		args = append(args, searchArgs...)
		argIdx = next
	}

	if gender != "" {
		if gender == "NONE" {
			where = append(where, "(c.gender IS NULL OR c.gender = '')")
		} else {
			where = append(where, fmt.Sprintf("c.gender = $%d", argIdx))
			args = append(args, gender)
			argIdx++
		}
	}

	if hasBirthday != nil {
		if *hasBirthday {
			where = append(where, "c.birthdate IS NOT NULL AND c.birthdate != ''")
		} else {
			where = append(where, "(c.birthdate IS NULL OR c.birthdate = '')")
		}
	}

	if hasIDCard != nil {
		if *hasIDCard {
			where = append(where, "EXISTS (SELECT 1 FROM identity_cards ic WHERE ic.user_id = c.user_id AND ic.contact_id = c.contact_id)")
		} else {
			where = append(where, "NOT EXISTS (SELECT 1 FROM identity_cards ic WHERE ic.user_id = c.user_id AND ic.contact_id = c.contact_id)")
		}
	}

	if hasOrganization != nil {
		if *hasOrganization {
			where = append(where, "EXISTS (SELECT 1 FROM contact_organizations co WHERE co.user_id = c.user_id AND co.contact_id = c.contact_id)")
		} else {
			where = append(where, "NOT EXISTS (SELECT 1 FROM contact_organizations co WHERE co.user_id = c.user_id AND co.contact_id = c.contact_id)")
		}
	}

	if len(organizationID) > 0 && organizationID[0] != "" {
		where = append(where, fmt.Sprintf("EXISTS (SELECT 1 FROM contact_organizations co WHERE co.user_id = c.user_id AND co.contact_id = c.contact_id AND co.organization_id = $%d AND COALESCE(co.deleted, 0) = 0)", argIdx))
		args = append(args, organizationID[0])
		argIdx++
	}

	if hasMaritalStatus != nil {
		if *hasMaritalStatus {
			where = append(where, "c.status_id IS NOT NULL AND c.status_id != ''")
		} else {
			where = append(where, "(c.status_id IS NULL OR c.status_id = '')")
		}
	}

	if statusID != "" {
		where = append(where, fmt.Sprintf("c.status_id = $%d", argIdx))
		args = append(args, statusID)
		argIdx++
	}

	if hasPhone != nil {
		if *hasPhone {
			where = append(where, "EXISTS (SELECT 1 FROM contact_phones cp WHERE cp.user_id = c.user_id AND cp.contact_id = c.contact_id)")
		} else {
			where = append(where, "NOT EXISTS (SELECT 1 FROM contact_phones cp WHERE cp.user_id = c.user_id AND cp.contact_id = c.contact_id)")
		}
	}

	if relationshipStatus != "" {
		if relationshipStatus == "NONE" {
			where = append(where, "c.relationship_status IS NULL")
		} else {
			where = append(where, fmt.Sprintf("c.relationship_status = $%d", argIdx))
			args = append(args, relationshipStatus)
			argIdx++
		}
	}

	// An unknown (NULL) children_count matches neither "with" nor "without".
	if hasChildren != nil {
		if *hasChildren {
			where = append(where, "c.children_count > 0")
		} else {
			where = append(where, "c.children_count = 0")
		}
	}

	whereClause := ""
	for i, w := range where {
		if i == 0 {
			whereClause = w
		} else {
			whereClause += " AND " + w
		}
	}

	var total int
	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM contacts c WHERE %s", whereClause)
	s.pool.QueryRow(ctx, countQuery, args...).Scan(&total)

	limitIdx := argIdx
	offsetIdx := argIdx + 1
	selectQuery := fmt.Sprintf(`
		SELECT c.user_id, c.contact_id, c.first_name, c.middle_name, c.surname,
		       c.birthdate, c.gender, c.status_id, ms.marital_status, c.relationship_status, c.children_count,
		       c.deceased, c.updated_at, c.created_at,
		       COALESCE(c.photo_path, '') AS photo_path,
		       COALESCE(pp.phone, '') AS primary_phone,
		       NOT COALESCE(pp.is_active, true) AS primary_phone_inactive,
		       COALESCE((SELECT e.email FROM contact_emails e
		                 WHERE e.user_id = c.user_id AND e.contact_id = c.contact_id
		                 ORDER BY e.email_id LIMIT 1), '') AS primary_email
		FROM contacts c
		LEFT JOIN marital_status ms ON c.status_id = ms.status_id
		LEFT JOIN LATERAL (
		    SELECT p.phone, p.is_active FROM contact_phones p
		    WHERE p.user_id = c.user_id AND p.contact_id = c.contact_id
		    ORDER BY p.is_active DESC, p.phone_id LIMIT 1
		) pp ON true
		WHERE %s
		ORDER BY c.first_name, c.surname, c.contact_id
		LIMIT $%d OFFSET $%d`, whereClause, limitIdx, offsetIdx)

	queryArgs := append(args, limit, offset)
	rows, err := s.pool.Query(ctx, selectQuery, queryArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var contacts []model.Contact
	for rows.Next() {
		var c model.Contact
		if err := rows.Scan(
			&c.UserID, &c.ContactID, &c.FirstName, &c.MiddleName, &c.Surname,
			&c.Birthdate, &c.Gender, &c.StatusID, &c.MaritalStatus, &c.RelationshipStatus, &c.ChildrenCount,
			&c.Deceased, &c.UpdatedAt, &c.CreatedAt,
			&c.PhotoPath,
			&c.PrimaryPhone, &c.PrimaryPhoneInactive, &c.PrimaryEmail,
		); err != nil {
			return nil, 0, err
		}
		contacts = append(contacts, c)
	}
	return contacts, total, rows.Err()
}

func (s *Store) GetContact(userID, contactID string) (model.Contact, error) {
	var c model.Contact
	err := s.pool.QueryRow(context.Background(),
		`SELECT c.user_id, c.contact_id, c.first_name, c.middle_name, c.surname,
		        c.birthdate, c.gender, c.status_id, ms.marital_status, c.relationship_status, c.children_count,
		        c.deceased, c.updated_at, COALESCE(c.photo_path, '')
		 FROM contacts c
		 LEFT JOIN marital_status ms ON c.status_id = ms.status_id
		 WHERE c.user_id = $1 AND c.contact_id = $2 AND c.deleted = 0`,
		userID, contactID,
	).Scan(&c.UserID, &c.ContactID, &c.FirstName, &c.MiddleName, &c.Surname,
		&c.Birthdate, &c.Gender, &c.StatusID, &c.MaritalStatus, &c.RelationshipStatus, &c.ChildrenCount,
		&c.Deceased, &c.UpdatedAt, &c.PhotoPath)
	return c, err
}

func (s *Store) CreateContact(userID string, c model.Contact) (model.Contact, error) {
	c.UserID = userID
	if c.ContactID == "" {
		c.ContactID = genID("cnt")
	}
	c.UpdatedAt = time.Now().UnixMilli()
	c.CreatedAt = c.UpdatedAt
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contacts (user_id, contact_id, first_name, middle_name, surname,
		        birthdate, gender, status_id, relationship_status, children_count, deceased, updated_at, created_at, deleted)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 0)`,
		c.UserID, c.ContactID, c.FirstName, c.MiddleName, c.Surname,
		c.Birthdate, c.Gender, c.StatusID, c.RelationshipStatus, c.ChildrenCount, c.Deceased, c.UpdatedAt, c.CreatedAt,
	)
	return c, err
}

func (s *Store) UpdateContact(userID string, c model.Contact) error {
	c.UpdatedAt = time.Now().UnixMilli()
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contacts
		 SET first_name = $3, middle_name = $4, surname = $5, birthdate = $6,
		     gender = $7, status_id = $8, relationship_status = $9, children_count = $10,
		     deceased = $11, updated_at = $12
		 WHERE user_id = $1 AND contact_id = $2 AND deleted = 0`,
		userID, c.ContactID, c.FirstName, c.MiddleName, c.Surname,
		c.Birthdate, c.Gender, c.StatusID, c.RelationshipStatus, c.ChildrenCount, c.Deceased, c.UpdatedAt,
	)
	return err
}

func (s *Store) DeleteContact(userID, contactID string) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contacts SET deleted = 1 WHERE user_id = $1 AND contact_id = $2`,
		userID, contactID,
	)
	return err
}

// SetContactPhotoPath sets (or, when empty, clears) the contact's photo object path.
// It deliberately leaves updated_at alone: photos are not part of sync.
func (s *Store) SetContactPhotoPath(userID, contactID, path string) error {
	var v any
	if path != "" {
		v = path
	}
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contacts SET photo_path = $3 WHERE user_id = $1 AND contact_id = $2 AND deleted = 0`,
		userID, contactID, v,
	)
	return err
}

// ──────────────────────────── Contact Full ────────────────────

func nullStr(ns sql.NullString) *string {
	if ns.Valid {
		return &ns.String
	}
	return nil
}

func nullInt64(n sql.NullInt64) *int64 {
	if n.Valid {
		return &n.Int64
	}
	return nil
}

func (s *Store) GetContactFull(userID, contactID string) (map[string]interface{}, error) {
	c, err := s.GetContact(userID, contactID)
	if err != nil {
		return nil, err
	}

	result := map[string]interface{}{
		"user_id":             c.UserID,
		"contact_id":          c.ContactID,
		"first_name":          c.FirstName,
		"middle_name":         nullStr(c.MiddleName),
		"surname":             c.Surname,
		"birthdate":           nullStr(c.Birthdate),
		"gender":              nullStr(c.Gender),
		"status_id":           nullStr(c.StatusID),
		"marital_status":      c.MaritalStatus.String,
		"relationship_status": nullStr(c.RelationshipStatus),
		"children_count":      nullInt64(c.ChildrenCount),
		"deceased":            c.Deceased,
		"updated_at":          c.UpdatedAt,
		// Internal: the app layer swaps this for a signed photo_url.
		"photo_path": c.PhotoPath,
	}

	// The sections are independent, so fetch them concurrently and skip the
	// COUNT(*) round-trips: over a remote DB the latency is the round-trips,
	// not the queries. A failed section is left out, as before.
	ns := s.withoutCount()
	var mu sync.Mutex
	var wg sync.WaitGroup
	section := func(key string, load func() (interface{}, error)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if v, err := load(); err == nil {
				mu.Lock()
				result[key] = v
				mu.Unlock()
			}
		}()
	}

	section("phones", func() (interface{}, error) { v, _, err := ns.ListPhones(userID, contactID, 10000, 0); return v, err })
	section("emails", func() (interface{}, error) { v, _, err := ns.ListEmails(userID, contactID, 10000, 0); return v, err })
	section("urls", func() (interface{}, error) { v, _, err := ns.ListUrls(userID, contactID, 10000, 0); return v, err })
	section("notes", func() (interface{}, error) { v, _, err := ns.ListNotes(userID, contactID, 10000, 0); return v, err })
	section("keywords", func() (interface{}, error) {
		keywords, _, err := ns.ListKeywords(userID, contactID, 10000, 0)
		kws := make([]string, len(keywords))
		for i, k := range keywords {
			kws[i] = k.Keyword
		}
		return kws, err
	})
	section("identity_cards", func() (interface{}, error) { v, _, err := ns.ListCards(userID, contactID, 10000, 0); return v, err })
	section("bank_accounts", func() (interface{}, error) {
		v, _, err := ns.ListBankAccounts(userID, contactID, 10000, 0)
		return v, err
	})
	section("relationships", func() (interface{}, error) {
		v, _, err := ns.ListRelationships(userID, contactID, 10000, 0)
		return v, err
	})
	section("organizations", func() (interface{}, error) {
		v, _, err := ns.ListOrganizations(userID, contactID, 10000, 0)
		return v, err
	})
	section("locations", func() (interface{}, error) { v, _, err := ns.ListLocations(userID, contactID, 10000, 0); return v, err })
	section("partnerships", func() (interface{}, error) {
		v, _, err := ns.ListPartnerships(userID, contactID, 10000, 0)
		return v, err
	})
	section("nationalities", func() (interface{}, error) {
		v, _, err := ns.ListNationalities(userID, contactID, 10000, 0)
		return v, err
	})
	wg.Wait()

	return result, nil
}

// ──────────────────────────── Locations ────────────────────────

func (s *Store) ListLocations(userID, contactID string, limit, offset int) ([]model.ContactLocation, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		if err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM contact_locations WHERE user_id = $1 AND contact_id = $2`, userID, contactID).Scan(&total); err != nil {
			return nil, 0, err
		}
	}
	rows, err := s.pool.Query(ctx, `SELECT user_id, contact_id, location_id, location_type, address, city, region, country, postal_code, latitude, longitude FROM contact_locations WHERE user_id = $1 AND contact_id = $2 ORDER BY location_id LIMIT $3 OFFSET $4`, userID, contactID, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := []model.ContactLocation{}
	for rows.Next() {
		var location model.ContactLocation
		if err := rows.Scan(&location.UserID, &location.ContactID, &location.LocationID, &location.LocationType, &location.Address, &location.City, &location.Region, &location.Country, &location.PostalCode, &location.Latitude, &location.Longitude); err != nil {
			return nil, 0, err
		}
		items = append(items, location)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateLocation(userID, contactID string, location model.ContactLocation) (model.ContactLocation, error) {
	location.UserID, location.ContactID = userID, contactID
	if location.LocationID == "" {
		location.LocationID = genID("loc")
	}
	_, err := s.pool.Exec(context.Background(), `INSERT INTO contact_locations (user_id, contact_id, location_id, location_type, address, city, region, country, postal_code, latitude, longitude) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, location.UserID, location.ContactID, location.LocationID, location.LocationType, location.Address, location.City, location.Region, location.Country, location.PostalCode, location.Latitude, location.Longitude)
	return location, err
}

func (s *Store) UpdateLocation(userID, contactID string, location model.ContactLocation) error {
	_, err := s.pool.Exec(context.Background(), `UPDATE contact_locations SET location_type=$4, address=$5, city=$6, region=$7, country=$8, postal_code=$9, latitude=$10, longitude=$11 WHERE user_id=$1 AND contact_id=$2 AND location_id=$3`, userID, contactID, location.LocationID, location.LocationType, location.Address, location.City, location.Region, location.Country, location.PostalCode, location.Latitude, location.Longitude)
	return err
}

func (s *Store) DeleteLocation(userID, contactID, locationID string) error {
	_, err := s.pool.Exec(context.Background(), `DELETE FROM contact_locations WHERE user_id=$1 AND contact_id=$2 AND location_id=$3`, userID, contactID, locationID)
	return err
}

// ──────────────────────────── Nationalities ────────────────────

func (s *Store) ListNationalities(userID, contactID string, limit, offset int) ([]model.ContactNationality, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		if err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM contact_nationalities WHERE user_id = $1 AND contact_id = $2`, userID, contactID).Scan(&total); err != nil {
			return nil, 0, err
		}
	}
	rows, err := s.pool.Query(ctx, `SELECT user_id, contact_id, nationality_id, country_code, acquired_at, note FROM contact_nationalities WHERE user_id = $1 AND contact_id = $2 ORDER BY country_code LIMIT $3 OFFSET $4`, userID, contactID, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := []model.ContactNationality{}
	for rows.Next() {
		var n model.ContactNationality
		if err := rows.Scan(&n.UserID, &n.ContactID, &n.NationalityID, &n.CountryCode, &n.AcquiredAt, &n.Note); err != nil {
			return nil, 0, err
		}
		items = append(items, n)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateNationality(userID, contactID string, n model.ContactNationality) (model.ContactNationality, error) {
	n.UserID, n.ContactID = userID, contactID
	if n.NationalityID == "" {
		n.NationalityID = genID("nat")
	}
	_, err := s.pool.Exec(context.Background(), `INSERT INTO contact_nationalities (user_id, contact_id, nationality_id, country_code, acquired_at, note) VALUES ($1,$2,$3,$4,$5,$6)`, n.UserID, n.ContactID, n.NationalityID, n.CountryCode, n.AcquiredAt, n.Note)
	return n, err
}

func (s *Store) UpdateNationality(userID, contactID string, n model.ContactNationality) error {
	_, err := s.pool.Exec(context.Background(), `UPDATE contact_nationalities SET country_code=$4, acquired_at=$5, note=$6 WHERE user_id=$1 AND contact_id=$2 AND nationality_id=$3`, userID, contactID, n.NationalityID, n.CountryCode, n.AcquiredAt, n.Note)
	return err
}

func (s *Store) DeleteNationality(userID, contactID, nationalityID string) error {
	_, err := s.pool.Exec(context.Background(), `DELETE FROM contact_nationalities WHERE user_id=$1 AND contact_id=$2 AND nationality_id=$3`, userID, contactID, nationalityID)
	return err
}

// ──────────────────────────── Phones ──────────────────────────

func (s *Store) ListPhones(userID, contactID string, limit, offset int) ([]model.ContactPhone, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_phones WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, phone_id, phone, label, created_at, is_active
		 FROM contact_phones WHERE user_id = $1 AND contact_id = $2
		 ORDER BY phone_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactPhone
	for rows.Next() {
		var p model.ContactPhone
		if err := rows.Scan(&p.UserID, &p.ContactID, &p.PhoneID, &p.Phone, &p.Label, &p.CreatedAt, &p.IsActive); err != nil {
			return nil, 0, err
		}
		items = append(items, p)
	}
	return items, total, rows.Err()
}

func (s *Store) CreatePhone(userID, contactID string, p model.ContactPhone) (model.ContactPhone, error) {
	p.UserID = userID
	p.ContactID = contactID
	if p.PhoneID == "" {
		p.PhoneID = genID("phn")
	}
	if p.CreatedAt == 0 {
		p.CreatedAt = time.Now().UnixMilli()
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_phones (user_id, contact_id, phone_id, phone, label, created_at, is_active)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		p.UserID, p.ContactID, p.PhoneID, p.Phone, p.Label, p.CreatedAt, p.IsActive,
	)
	return p, err
}

func (s *Store) UpdatePhone(userID, contactID string, p model.ContactPhone) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_phones SET phone = $4, label = $5, is_active = $6, updated_at = $7
		 WHERE user_id = $1 AND contact_id = $2 AND phone_id = $3`,
		userID, contactID, p.PhoneID, p.Phone, p.Label, p.IsActive, time.Now().UnixMilli(),
	)
	return err
}

func (s *Store) DeletePhone(userID, contactID, phoneID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_phones WHERE user_id = $1 AND contact_id = $2 AND phone_id = $3`,
		userID, contactID, phoneID,
	)
	return err
}

// ──────────────────────────── Emails ──────────────────────────

func (s *Store) ListEmails(userID, contactID string, limit, offset int) ([]model.ContactEmail, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_emails WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, email_id, email, label
		 FROM contact_emails WHERE user_id = $1 AND contact_id = $2
		 ORDER BY email_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactEmail
	for rows.Next() {
		var e model.ContactEmail
		if err := rows.Scan(&e.UserID, &e.ContactID, &e.EmailID, &e.Email, &e.Label); err != nil {
			return nil, 0, err
		}
		items = append(items, e)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateEmail(userID, contactID string, e model.ContactEmail) (model.ContactEmail, error) {
	e.UserID = userID
	e.ContactID = contactID
	if e.EmailID == "" {
		e.EmailID = genID("eml")
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_emails (user_id, contact_id, email_id, email, label)
		 VALUES ($1, $2, $3, $4, $5)`,
		e.UserID, e.ContactID, e.EmailID, e.Email, e.Label,
	)
	return e, err
}

func (s *Store) UpdateEmail(userID, contactID string, e model.ContactEmail) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_emails SET email = $4, label = $5
		 WHERE user_id = $1 AND contact_id = $2 AND email_id = $3`,
		userID, contactID, e.EmailID, e.Email, e.Label,
	)
	return err
}

func (s *Store) DeleteEmail(userID, contactID, emailID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_emails WHERE user_id = $1 AND contact_id = $2 AND email_id = $3`,
		userID, contactID, emailID,
	)
	return err
}

// ──────────────────────────── URLs ────────────────────────────

func (s *Store) ListUrls(userID, contactID string, limit, offset int) ([]model.ContactUrl, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_urls WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, url_id, url, label
		 FROM contact_urls WHERE user_id = $1 AND contact_id = $2
		 ORDER BY url_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactUrl
	for rows.Next() {
		var u model.ContactUrl
		if err := rows.Scan(&u.UserID, &u.ContactID, &u.URLID, &u.URL, &u.Label); err != nil {
			return nil, 0, err
		}
		items = append(items, u)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateUrl(userID, contactID string, u model.ContactUrl) (model.ContactUrl, error) {
	u.UserID = userID
	u.ContactID = contactID
	if u.URLID == "" {
		u.URLID = genID("url")
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_urls (user_id, contact_id, url_id, url, label)
		 VALUES ($1, $2, $3, $4, $5)`,
		u.UserID, u.ContactID, u.URLID, u.URL, u.Label,
	)
	return u, err
}

func (s *Store) UpdateUrl(userID, contactID string, u model.ContactUrl) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_urls SET url = $4, label = $5
		 WHERE user_id = $1 AND contact_id = $2 AND url_id = $3`,
		userID, contactID, u.URLID, u.URL, u.Label,
	)
	return err
}

func (s *Store) DeleteUrl(userID, contactID, urlID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_urls WHERE user_id = $1 AND contact_id = $2 AND url_id = $3`,
		userID, contactID, urlID,
	)
	return err
}

// ──────────────────────────── Notes ───────────────────────────

func (s *Store) ListNotes(userID, contactID string, limit, offset int) ([]model.ContactNote, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_notes WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, note_id, note, updated_at
		 FROM contact_notes WHERE user_id = $1 AND contact_id = $2
		 ORDER BY updated_at DESC
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactNote
	for rows.Next() {
		var n model.ContactNote
		if err := rows.Scan(&n.UserID, &n.ContactID, &n.NoteID, &n.Note, &n.UpdatedAt); err != nil {
			return nil, 0, err
		}
		items = append(items, n)
	}
	return items, total, rows.Err()
}

func (s *Store) CountNotes(userID, contactID string) (int, error) {
	var total int
	err := s.pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM contact_notes WHERE user_id = $1 AND contact_id = $2 AND (deleted = 0 OR deleted IS NULL)`,
		userID, contactID,
	).Scan(&total)
	return total, err
}

func (s *Store) CreateNote(userID, contactID string, n model.ContactNote) (model.ContactNote, error) {
	n.UserID = userID
	n.ContactID = contactID
	if n.NoteID == "" {
		n.NoteID = genID("nte")
	}
	n.UpdatedAt = time.Now().UnixMilli()
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_notes (user_id, contact_id, note_id, note, updated_at)
		 VALUES ($1, $2, $3, $4, $5)`,
		n.UserID, n.ContactID, n.NoteID, n.Note, n.UpdatedAt,
	)
	return n, err
}

func (s *Store) UpdateNote(userID, contactID string, n model.ContactNote) error {
	n.UpdatedAt = time.Now().UnixMilli()
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_notes SET note = $4, updated_at = $5
		 WHERE user_id = $1 AND contact_id = $2 AND note_id = $3`,
		userID, contactID, n.NoteID, n.Note, n.UpdatedAt,
	)
	return err
}

func (s *Store) DeleteNote(userID, contactID, noteID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_notes WHERE user_id = $1 AND contact_id = $2 AND note_id = $3`,
		userID, contactID, noteID,
	)
	return err
}

// ──────────────────────────── Keywords ────────────────────────

func (s *Store) ListKeywords(userID, contactID string, limit, offset int) ([]model.ContactKeyword, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_keywords WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, keyword
		 FROM contact_keywords WHERE user_id = $1 AND contact_id = $2
		 ORDER BY keyword
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactKeyword
	for rows.Next() {
		var k model.ContactKeyword
		if err := rows.Scan(&k.UserID, &k.ContactID, &k.Keyword); err != nil {
			return nil, 0, err
		}
		items = append(items, k)
	}
	return items, total, rows.Err()
}

func (s *Store) AddKeyword(userID, contactID, keyword string) error {
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_keywords (user_id, contact_id, keyword)
		 VALUES ($1, $2, $3)`,
		userID, contactID, keyword,
	)
	return err
}

func (s *Store) DeleteKeyword(userID, contactID, keyword string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_keywords WHERE user_id = $1 AND contact_id = $2 AND keyword = $3`,
		userID, contactID, keyword,
	)
	return err
}

// ──────────────────────────── Identity Cards ──────────────────

func (s *Store) ListCards(userID, contactID string, limit, offset int) ([]model.IdentityCard, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM identity_cards WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, card_id, doc_type, card_number, issue_date, expiry_date, country_code
		 FROM identity_cards WHERE user_id = $1 AND contact_id = $2
		 ORDER BY card_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.IdentityCard
	for rows.Next() {
		var c model.IdentityCard
		if err := rows.Scan(&c.UserID, &c.ContactID, &c.CardID, &c.DocType,
			&c.CardNumber, &c.IssueDate, &c.ExpiryDate, &c.CountryCode); err != nil {
			return nil, 0, err
		}
		items = append(items, c)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateCard(userID, contactID string, c model.IdentityCard) (model.IdentityCard, error) {
	c.UserID = userID
	c.ContactID = contactID
	if c.CardID == "" {
		c.CardID = genID("crd")
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO identity_cards (user_id, contact_id, card_id, doc_type, card_number, issue_date, expiry_date, country_code)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		c.UserID, c.ContactID, c.CardID, c.DocType, c.CardNumber, c.IssueDate, c.ExpiryDate, c.CountryCode,
	)
	return c, err
}

func (s *Store) UpdateCard(userID, contactID string, c model.IdentityCard) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE identity_cards SET doc_type = $4, card_number = $5, issue_date = $6, expiry_date = $7, country_code = $8
		 WHERE user_id = $1 AND contact_id = $2 AND card_id = $3`,
		userID, contactID, c.CardID, c.DocType, c.CardNumber, c.IssueDate, c.ExpiryDate, c.CountryCode,
	)
	return err
}

func (s *Store) DeleteCard(userID, contactID, cardID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM identity_cards WHERE user_id = $1 AND contact_id = $2 AND card_id = $3`,
		userID, contactID, cardID,
	)
	return err
}

// ──────────────────────────── Bank Accounts ───────────────────

func (s *Store) ListBankAccounts(userID, contactID string, limit, offset int) ([]model.ContactBankAccount, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_bank_accounts WHERE user_id = $1 AND contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT user_id, contact_id, bank_account_id, bank_name, account_number, account_type, label
		 FROM contact_bank_accounts WHERE user_id = $1 AND contact_id = $2
		 ORDER BY bank_account_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactBankAccount
	for rows.Next() {
		var b model.ContactBankAccount
		if err := rows.Scan(&b.UserID, &b.ContactID, &b.BankAccountID, &b.BankName,
			&b.AccountNumber, &b.AccountType, &b.Label); err != nil {
			return nil, 0, err
		}
		items = append(items, b)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateBankAccount(userID, contactID string, b model.ContactBankAccount) (model.ContactBankAccount, error) {
	b.UserID = userID
	b.ContactID = contactID
	if b.BankAccountID == "" {
		b.BankAccountID = genID("bak")
	}
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_bank_accounts (user_id, contact_id, bank_account_id, bank_name, account_number, account_type, label)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		b.UserID, b.ContactID, b.BankAccountID, b.BankName, b.AccountNumber, b.AccountType, b.Label,
	)
	return b, err
}

func (s *Store) UpdateBankAccount(userID, contactID string, b model.ContactBankAccount) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_bank_accounts SET bank_name = $4, account_number = $5, account_type = $6, label = $7
		 WHERE user_id = $1 AND contact_id = $2 AND bank_account_id = $3`,
		userID, contactID, b.BankAccountID, b.BankName, b.AccountNumber, b.AccountType, b.Label,
	)
	return err
}

func (s *Store) DeleteBankAccount(userID, contactID, bankAccountID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_bank_accounts WHERE user_id = $1 AND contact_id = $2 AND bank_account_id = $3`,
		userID, contactID, bankAccountID,
	)
	return err
}

// ──────────────────────────── Relationships ───────────────────

func (s *Store) ListRelationships(userID, contactID string, limit, offset int) ([]model.ContactRelationship, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_relationships r WHERE r.user_id = $1 AND r.contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT r.user_id, r.contact_id, r.related_contact_id,
		        COALESCE(c.first_name || ' ' || c.surname, '') AS related_contact_name,
		        r.type_id, rt.label AS type_label
		 FROM contact_relationships r
		 LEFT JOIN contacts c ON c.user_id = r.user_id AND c.contact_id = r.related_contact_id
		 LEFT JOIN relationship_types rt ON rt.type_id = r.type_id
		 WHERE r.user_id = $1 AND r.contact_id = $2
		 ORDER BY r.related_contact_id
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactRelationship
	for rows.Next() {
		var r model.ContactRelationship
		if err := rows.Scan(&r.UserID, &r.ContactID, &r.RelatedContactID,
			&r.RelatedContactName, &r.TypeID, &r.TypeLabel); err != nil {
			return nil, 0, err
		}
		items = append(items, r)
	}
	return items, total, rows.Err()
}

func (s *Store) CreateRelationship(userID, contactID string, r model.ContactRelationship) (model.ContactRelationship, error) {
	r.UserID = userID
	r.ContactID = contactID
	_, err := s.pool.Exec(context.Background(),
		`INSERT INTO contact_relationships (user_id, contact_id, related_contact_id, type_id)
		 VALUES ($1, $2, $3, $4)`,
		r.UserID, r.ContactID, r.RelatedContactID, r.TypeID,
	)
	return r, err
}

func (s *Store) DeleteRelationship(userID, contactID, relatedContactID, typeID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_relationships
		 WHERE user_id = $1 AND contact_id = $2 AND related_contact_id = $3 AND type_id = $4`,
		userID, contactID, relatedContactID, typeID,
	)
	return err
}

// ──────────────────────────── Contact Organizations ───────────

func (s *Store) ListOrganizations(userID, contactID string, limit, offset int) ([]model.ContactOrganization, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	if !s.skipCount {
		s.pool.QueryRow(ctx,
			`SELECT COUNT(*) FROM contact_organizations co WHERE co.user_id = $1 AND co.contact_id = $2`,
			userID, contactID,
		).Scan(&total)
	}

	rows, err := s.pool.Query(ctx,
		`SELECT co.user_id, co.contact_id, co.organization_id, o.name AS organization_name,
		        co.achievement, co.date
		 FROM contact_organizations co
		 LEFT JOIN organizations o ON o.organization_id = co.organization_id
		 WHERE co.user_id = $1 AND co.contact_id = $2
		 ORDER BY co.date DESC
		 LIMIT $3 OFFSET $4`,
		userID, contactID, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.ContactOrganization
	for rows.Next() {
		var o model.ContactOrganization
		if err := rows.Scan(&o.UserID, &o.ContactID, &o.OrganizationID,
			&o.OrganizationName, &o.Achievement, &o.Date); err != nil {
			return nil, 0, err
		}
		items = append(items, o)
	}
	return items, total, rows.Err()
}

// ErrOrganizationNotOwned is returned when the requested organization_id
// does not exist or does not belong to the given user. Organizations are
// single-tenant: linking a contact to one owned by another user (or to a
// nonexistent one) is rejected rather than silently allowed.
var ErrOrganizationNotOwned = errors.New("organization not owned by user")

func (s *Store) CreateOrganization(userID, contactID string, o model.ContactOrganization) (model.ContactOrganization, error) {
	o.UserID = userID
	o.ContactID = contactID

	var ownerID string
	err := s.pool.QueryRow(context.Background(),
		`SELECT user_id FROM organizations WHERE organization_id = $1`,
		o.OrganizationID,
	).Scan(&ownerID)
	if err != nil || !orgscope.Owns(ownerID, userID) {
		return o, ErrOrganizationNotOwned
	}

	_, err = s.pool.Exec(context.Background(),
		`INSERT INTO contact_organizations (user_id, contact_id, organization_id, achievement, date)
		 VALUES ($1, $2, $3, $4, $5)`,
		o.UserID, o.ContactID, o.OrganizationID, o.Achievement, o.Date,
	)
	return o, err
}

func (s *Store) UpdateOrganization(userID, contactID string, o model.ContactOrganization) error {
	_, err := s.pool.Exec(context.Background(),
		`UPDATE contact_organizations SET achievement = $4, date = $5
		 WHERE user_id = $1 AND contact_id = $2 AND organization_id = $3`,
		userID, contactID, o.OrganizationID, o.Achievement, o.Date,
	)
	return err
}

func (s *Store) DeleteOrganization(userID, contactID, organizationID string) error {
	_, err := s.pool.Exec(context.Background(),
		`DELETE FROM contact_organizations
		 WHERE user_id = $1 AND contact_id = $2 AND organization_id = $3`,
		userID, contactID, organizationID,
	)
	return err
}

// ──────────────────────────── Reference tables ────────────────

func (s *Store) ListMaritalStatuses() ([]model.MaritalStatus, error) {
	rows, err := s.pool.Query(context.Background(),
		`SELECT status_id, marital_status FROM marital_status ORDER BY status_id`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []model.MaritalStatus
	for rows.Next() {
		var ms model.MaritalStatus
		if err := rows.Scan(&ms.StatusID, &ms.MaritalStatus); err != nil {
			return nil, err
		}
		items = append(items, ms)
	}
	return items, rows.Err()
}

func (s *Store) ListRelationshipTypes() ([]model.RelationshipType, error) {
	rows, err := s.pool.Query(context.Background(),
		`SELECT type_id, label FROM relationship_types ORDER BY type_id`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []model.RelationshipType
	for rows.Next() {
		var rt model.RelationshipType
		if err := rows.Scan(&rt.TypeID, &rt.Label); err != nil {
			return nil, err
		}
		items = append(items, rt)
	}
	return items, rows.Err()
}

func (s *Store) ListOrganizationsByUser(userID string) ([]model.Organization, error) {
	rows, err := s.pool.Query(context.Background(),
		`SELECT organization_id, name FROM organizations WHERE user_id = $1 ORDER BY name`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []model.Organization
	for rows.Next() {
		var o model.Organization
		if err := rows.Scan(&o.OrganizationID, &o.Name); err != nil {
			return nil, err
		}
		items = append(items, o)
	}
	return items, rows.Err()
}

// CreateOrganizationForUser creates a new organization owned by userID. If
// the user already has an organization with that exact name, the existing
// organization is returned unchanged instead of erroring on the
// UNIQUE(user_id, name) constraint — creating "the same" organization twice
// (e.g. a race between two tabs) is idempotent from the caller's point of
// view.
func (s *Store) CreateOrganizationForUser(userID, name string) (model.Organization, error) {
	o := model.Organization{
		OrganizationID: genID("org"),
		Name:           strings.ToUpper(name),
		UserID:         userID,
	}
	err := s.pool.QueryRow(context.Background(),
		`INSERT INTO organizations (organization_id, user_id, name) VALUES ($1, $2, $3)
		 ON CONFLICT (user_id, name) DO UPDATE SET name = EXCLUDED.name
		 RETURNING organization_id, name`,
		o.OrganizationID, o.UserID, o.Name,
	).Scan(&o.OrganizationID, &o.Name)
	return o, err
}

// ListAchievementsByUser returns the user's distinct, trimmed, non-empty
// achievement values across their non-deleted contact organizations,
// ordered by frequency desc then alphabetically, capped at
// achievements.MaxResults. When organizationID is non-empty, results are
// scoped to that organization.
func (s *Store) ListAchievementsByUser(userID, organizationID string) ([]string, error) {
	ctx := context.Background()
	query := `SELECT achievement FROM contact_organizations
	          WHERE user_id = $1 AND deleted = 0
	            AND achievement IS NOT NULL AND achievement <> ''`
	args := []any{userID}
	if organizationID != "" {
		query += ` AND organization_id = $2`
		args = append(args, organizationID)
	}

	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var raw []string
	for rows.Next() {
		var a string
		if err := rows.Scan(&a); err != nil {
			return nil, err
		}
		raw = append(raw, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return achievements.Rank(raw), nil
}

// ──────────────────────────── Birthdays ───────────────────────

func (s *Store) GetBirthdaysThisMonth(userID string, month, year, limit, offset int) ([]model.Contact, int, error) {
	ctx := context.Background()
	limit = clampLimit(limit)
	if offset < 0 {
		offset = 0
	}
	var total int
	s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM contacts c
		 WHERE c.user_id = $1 AND c.deleted = 0
		   AND EXTRACT(MONTH FROM (CASE WHEN c.birthdate IS NULL OR c.birthdate = '' THEN NULL::date WHEN c.birthdate ~ '^\d{2}/\d{2}/\d{4}$' THEN to_date(c.birthdate, 'DD/MM/YYYY') ELSE c.birthdate::date END)) = $2`,
		userID, month,
	).Scan(&total)

	rows, err := s.pool.Query(ctx,
		`SELECT c.user_id, c.contact_id, c.first_name, c.middle_name, c.surname,
		        c.birthdate, c.gender, c.status_id, ms.marital_status, c.relationship_status, c.children_count,
		        c.deceased, c.updated_at
		 FROM contacts c
		 LEFT JOIN marital_status ms ON c.status_id = ms.status_id
		 WHERE c.user_id = $1 AND c.deleted = 0
		   AND EXTRACT(MONTH FROM (CASE WHEN c.birthdate IS NULL OR c.birthdate = '' THEN NULL::date WHEN c.birthdate ~ '^\d{2}/\d{2}/\d{4}$' THEN to_date(c.birthdate, 'DD/MM/YYYY') ELSE c.birthdate::date END)) = $2
		 ORDER BY EXTRACT(DAY FROM (CASE WHEN c.birthdate IS NULL OR c.birthdate = '' THEN NULL::date WHEN c.birthdate ~ '^\d{2}/\d{2}/\d{4}$' THEN to_date(c.birthdate, 'DD/MM/YYYY') ELSE c.birthdate::date END)), c.contact_id
		 LIMIT $3 OFFSET $4`,
		userID, month, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var items []model.Contact
	for rows.Next() {
		var c model.Contact
		if err := rows.Scan(&c.UserID, &c.ContactID, &c.FirstName, &c.MiddleName,
			&c.Surname, &c.Birthdate, &c.Gender, &c.StatusID,
			&c.MaritalStatus, &c.RelationshipStatus, &c.ChildrenCount, &c.Deceased, &c.UpdatedAt); err != nil {
			return nil, 0, err
		}
		items = append(items, c)
	}
	return items, total, rows.Err()
}
