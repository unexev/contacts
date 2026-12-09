package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ErrInvalidImport marks data the database rejected (missing required
// column, failed check, wrong type). Nothing is written when it is returned.
var ErrInvalidImport = errors.New("invalid import data")

// ImportTableResult counts what happened to the rows of one table.
type ImportTableResult struct {
	Created int `json:"created"`
	Updated int `json:"updated"`
	// Skipped rows were left alone: the account holds a newer version, the
	// row points at a contact that does not exist, or it is a duplicate.
	Skipped int `json:"skipped"`
}

// ImportResult is keyed by the table names of ExportData.
type ImportResult map[string]ImportTableResult

// importTable describes how one export array is merged into its table.
type importTable struct {
	key    string   // name in the export document
	table  string   // database table
	pk     []string // primary key without user_id
	cols   []string // columns copied from the file, besides pk, updated_at and deleted
	keep   []string // columns in cols that are never overwritten on update
	parent bool     // rows hang off contacts.contact_id
	// extra removes staged rows that cannot be inserted; it returns the SQL of
	// a DELETE over the staging table named imp.
	extra string
}

var importTables = []importTable{
	{key: "contacts", table: "contacts", pk: []string{"contact_id"},
		cols: []string{"first_name", "middle_name", "surname", "birthdate", "gender", "status_id",
			"relationship_status", "children_count", "deceased", "created_at"},
		keep: []string{"created_at"}},
	{key: "phones", table: "contact_phones", pk: []string{"contact_id", "phone_id"}, parent: true,
		cols: []string{"phone", "label", "created_at", "is_active"}, keep: []string{"created_at"}},
	{key: "emails", table: "contact_emails", pk: []string{"contact_id", "email_id"}, parent: true,
		cols: []string{"email", "label"}},
	{key: "urls", table: "contact_urls", pk: []string{"contact_id", "url_id"}, parent: true,
		cols: []string{"url", "label"}},
	{key: "notes", table: "contact_notes", pk: []string{"contact_id", "note_id"}, parent: true,
		cols: []string{"note"}},
	{key: "keywords", table: "contact_keywords", pk: []string{"contact_id", "keyword"}, parent: true},
	{key: "identity_cards", table: "identity_cards", pk: []string{"contact_id", "card_id"}, parent: true,
		cols: []string{"doc_type", "card_number", "issue_date", "expiry_date", "country_code"}},
	{key: "bank_accounts", table: "contact_bank_accounts", pk: []string{"contact_id", "bank_account_id"}, parent: true,
		cols: []string{"bank_name", "account_number", "account_type", "label"}},
	{key: "locations", table: "contact_locations", pk: []string{"contact_id", "location_id"}, parent: true,
		cols: []string{"location_type", "address", "city", "region", "country", "postal_code", "latitude", "longitude"}},
	{key: "nationalities", table: "contact_nationalities", pk: []string{"contact_id", "nationality_id"}, parent: true,
		cols: []string{"country_code", "acquired_at", "note"}},
	{key: "partnerships", table: "contact_partnerships", pk: []string{"contact_id", "partnership_id"}, parent: true,
		cols:  []string{"partner_name", "partner_contact_id", "start_date", "end_date", "notes"},
		extra: `DELETE FROM imp WHERE btrim(coalesce(imp.partner_name, '')) = ''`},
	{key: "contact_organizations", table: "contact_organizations", pk: []string{"contact_id", "organization_id"}, parent: true,
		cols:  []string{"achievement", "date"},
		extra: `DELETE FROM imp WHERE NOT EXISTS (SELECT 1 FROM organizations o WHERE o.user_id = imp.user_id AND o.organization_id = imp.organization_id)`},
	{key: "relationships", table: "contact_relationships", pk: []string{"contact_id", "related_contact_id", "type_id"}, parent: true,
		extra: `DELETE FROM imp WHERE NOT EXISTS (SELECT 1 FROM contacts c WHERE c.user_id = imp.user_id AND c.contact_id = imp.related_contact_id)
		        OR NOT EXISTS (SELECT 1 FROM relationship_types rt WHERE rt.type_id = imp.type_id)`},
}

// ImportData merges an export into the user's account in one transaction:
// rows with the same id are updated unless the account holds a newer version,
// deleted rows come back, and nothing is ever removed. Every row is assigned
// to userID whatever user_id the file says. data maps the ExportData keys to
// their JSON arrays.
func (s *Store) ImportData(userID string, data map[string]json.RawMessage) (ImportResult, error) {
	ctx := context.Background()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	now := time.Now().UnixMilli()
	out := ImportResult{}

	orgMap, orgRes, err := importOrganizations(ctx, tx, userID, data["organizations"], now)
	if err != nil {
		return nil, wrapImportErr("organizations", err)
	}
	out["organizations"] = orgRes

	for _, t := range importTables {
		raw := data[t.key]
		if t.key == "contact_organizations" {
			if raw, err = remapOrganizationIDs(raw, orgMap); err != nil {
				return nil, fmt.Errorf("%w: contact_organizations", ErrInvalidImport)
			}
		}
		if t.key == "partnerships" {
			if raw, err = sanitizePartnershipRows(raw); err != nil {
				return nil, fmt.Errorf("%w: partnerships", ErrInvalidImport)
			}
		}
		res, err := importTableRows(ctx, tx, userID, t, raw, now)
		if err != nil {
			return nil, wrapImportErr(t.key, err)
		}
		out[t.key] = res
	}
	return out, tx.Commit(ctx)
}

// wrapImportErr turns data errors (SQLSTATE class 22 and 23) into
// ErrInvalidImport and leaves everything else as an internal error.
func wrapImportErr(key string, err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && (strings.HasPrefix(pg.Code, "22") || strings.HasPrefix(pg.Code, "23")) {
		return fmt.Errorf("%w: %s", ErrInvalidImport, key)
	}
	return fmt.Errorf("import %s: %w", key, err)
}

func importTableRows(ctx context.Context, tx pgx.Tx, userID string, t importTable, raw json.RawMessage, now int64) (ImportTableResult, error) {
	var res ImportTableResult
	if len(raw) == 0 || string(raw) == "null" {
		return res, nil
	}

	raw, err := unwrapNullValues(raw)
	if err != nil {
		return res, fmt.Errorf("%w: %s", ErrInvalidImport, t.key)
	}

	var total int
	if err := tx.QueryRow(ctx, `SELECT jsonb_array_length($1::jsonb)`, string(raw)).Scan(&total); err != nil {
		return res, err
	}
	if total == 0 {
		return res, nil
	}

	imp := "DROP TABLE IF EXISTS pg_temp.imp; CREATE TEMP TABLE imp (LIKE " + t.table + ") ON COMMIT DROP"
	if _, err := tx.Exec(ctx, imp); err != nil {
		return res, err
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO imp SELECT * FROM jsonb_populate_recordset(NULL::`+t.table+`, $1::jsonb)`, string(raw)); err != nil {
		return res, err
	}
	// The file never decides who owns a row.
	if _, err := tx.Exec(ctx, `UPDATE imp SET user_id = $1, deleted = 0`, userID); err != nil {
		return res, err
	}

	if t.parent {
		if _, err := tx.Exec(ctx, `DELETE FROM imp WHERE NOT EXISTS
			(SELECT 1 FROM contacts c WHERE c.user_id = imp.user_id AND c.contact_id = imp.contact_id)`); err != nil {
			return res, err
		}
	}
	if t.extra != "" {
		if _, err := tx.Exec(ctx, t.extra); err != nil {
			return res, err
		}
	}

	// Last write wins: keep what the account already has when it is newer.
	var match []string
	for _, k := range t.pk {
		match = append(match, "t."+k+" = imp."+k)
	}
	if _, err := tx.Exec(ctx, fmt.Sprintf(
		`DELETE FROM imp USING %s t WHERE t.user_id = imp.user_id AND %s AND COALESCE(t.deleted, 0) = 0
		 AND t.updated_at > COALESCE(imp.updated_at, 0)`,
		t.table, strings.Join(match, " AND "))); err != nil {
		return res, err
	}

	pk := strings.Join(t.pk, ", ")
	cols := append(append([]string{"user_id"}, t.pk...), t.cols...)
	sets := []string{}
	for _, c := range t.cols {
		if !contains(t.keep, c) {
			sets = append(sets, c+" = EXCLUDED."+c)
		}
	}
	sets = append(sets, "updated_at = EXCLUDED.updated_at", "deleted = 0")

	// Duplicates inside the file collapse to the newest copy.
	q := fmt.Sprintf(
		`INSERT INTO %[1]s (%[2]s, updated_at, deleted)
		 SELECT DISTINCT ON (%[3]s) %[2]s, $1, 0 FROM imp ORDER BY %[3]s, imp.updated_at DESC NULLS LAST
		 ON CONFLICT (user_id, %[3]s) DO UPDATE SET %[4]s
		 RETURNING (xmax = 0)`,
		t.table, strings.Join(cols, ", "), pk, strings.Join(sets, ", "))
	rows, err := tx.Query(ctx, q, now)
	if err != nil {
		return res, err
	}
	for rows.Next() {
		var created bool
		if err := rows.Scan(&created); err != nil {
			rows.Close()
			return res, err
		}
		if created {
			res.Created++
		} else {
			res.Updated++
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return res, err
	}
	res.Skipped = total - res.Created - res.Updated
	return res, nil
}

// nullValueKeys are the value fields of the sql.Null* types the export writes
// for nullable columns of the child tables, e.g. {"String":"EC","Valid":true}.
var nullValueKeys = map[string]bool{"String": true, "Int64": true, "Float64": true, "Bool": true}

// unwrapNullValues rewrites an export array so every sql.Null* object becomes
// the plain value (or null when not Valid). jsonb_populate_recordset would
// otherwise store the whole object as text in a text column. Values of any
// other shape are left untouched, and numbers keep their exact digits.
func unwrapNullValues(raw json.RawMessage) (json.RawMessage, error) {
	var rows []map[string]json.RawMessage
	if err := json.Unmarshal(raw, &rows); err != nil {
		return nil, err
	}
	for _, row := range rows {
		for k, v := range row {
			if plain, ok := unwrapNullValue(v); ok {
				row[k] = plain
			}
		}
	}
	return json.Marshal(rows)
}

func unwrapNullValue(v json.RawMessage) (json.RawMessage, bool) {
	if len(v) == 0 || v[0] != '{' {
		return nil, false
	}
	var obj map[string]json.RawMessage
	if json.Unmarshal(v, &obj) != nil || len(obj) != 2 {
		return nil, false
	}
	var valid bool
	if rv, ok := obj["Valid"]; !ok || json.Unmarshal(rv, &valid) != nil {
		return nil, false
	}
	for k, inner := range obj {
		if !nullValueKeys[k] {
			continue
		}
		if !valid {
			return json.RawMessage("null"), true
		}
		return inner, true
	}
	return nil, false
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

type importOrg struct {
	OrganizationID string `json:"organization_id"`
	Name           string `json:"name"`
}

// importOrganizations merges organizations by name. organization_id is unique
// across all users, so an id that belongs to someone else is replaced by a
// fresh one. The returned map sends the ids of the file to the ids in use.
func importOrganizations(ctx context.Context, tx pgx.Tx, userID string, raw json.RawMessage, now int64) (map[string]string, ImportTableResult, error) {
	var res ImportTableResult
	idMap := map[string]string{}
	if len(raw) == 0 || string(raw) == "null" {
		return idMap, res, nil
	}
	var orgs []importOrg
	if err := json.Unmarshal(raw, &orgs); err != nil {
		return nil, res, &pgconn.PgError{Code: "22P02"}
	}

	byName := map[string]string{}
	rows, err := tx.Query(ctx, `SELECT organization_id, name FROM organizations WHERE user_id = $1`, userID)
	if err != nil {
		return nil, res, err
	}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			rows.Close()
			return nil, res, err
		}
		byName[name] = id
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, res, err
	}

	for _, o := range orgs {
		name := strings.TrimSpace(o.Name)
		if name == "" || o.OrganizationID == "" {
			return nil, res, &pgconn.PgError{Code: "23502"}
		}
		if id, ok := byName[name]; ok {
			// Already there (possibly deleted): bring it back.
			tag, err := tx.Exec(ctx,
				`UPDATE organizations SET deleted = 0, updated_at = $3 WHERE user_id = $1 AND organization_id = $2 AND COALESCE(deleted, 0) = 1`,
				userID, id, now)
			if err != nil {
				return nil, res, err
			}
			if tag.RowsAffected() > 0 {
				res.Updated++
			} else {
				res.Skipped++
			}
			idMap[o.OrganizationID] = id
			continue
		}
		id := o.OrganizationID
		var taken bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM organizations WHERE organization_id = $1)`, id).Scan(&taken); err != nil {
			return nil, res, err
		}
		if taken {
			id = genID("org")
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO organizations (organization_id, user_id, name, updated_at, deleted) VALUES ($1, $2, $3, $4, 0)`,
			id, userID, name, now); err != nil {
			return nil, res, err
		}
		byName[name] = id
		idMap[o.OrganizationID] = id
		res.Created++
	}
	return idMap, res, nil
}

// remapOrganizationIDs rewrites organization_id in the contact_organizations
// rows; ids missing from the map are left as they are (the insert then drops
// the rows that point at no organization).
func remapOrganizationIDs(raw json.RawMessage, idMap map[string]string) (json.RawMessage, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return raw, nil
	}
	var rows []map[string]any
	if err := json.Unmarshal(raw, &rows); err != nil {
		return nil, err
	}
	for _, r := range rows {
		if id, ok := r["organization_id"].(string); ok {
			if to, ok := idMap[id]; ok {
				r["organization_id"] = to
			}
		}
	}
	return json.Marshal(rows)
}

// sanitizePartnershipRows applies to an imported file the rules REST and sync
// enforce on partnerships: nameless rows and rows that end before they start are
// dropped, impossible dates become null, and a link to the contact itself is cleared.
func sanitizePartnershipRows(raw json.RawMessage) (json.RawMessage, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return raw, nil
	}
	var rows []map[string]json.RawMessage
	if err := json.Unmarshal(raw, &rows); err != nil {
		return nil, err
	}
	str := func(v json.RawMessage) string {
		var s string
		if json.Unmarshal(v, &s) != nil {
			return ""
		}
		return strings.TrimSpace(s)
	}
	date := func(row map[string]json.RawMessage, key string) (time.Time, bool) {
		d, err := time.Parse("2006-01-02", str(row[key]))
		if err != nil {
			row[key] = json.RawMessage("null")
			return time.Time{}, false
		}
		return d, true
	}
	out := make([]map[string]json.RawMessage, 0, len(rows))
	for _, row := range rows {
		if str(row["partner_name"]) == "" {
			continue
		}
		if link := str(row["partner_contact_id"]); link != "" && link == str(row["contact_id"]) {
			row["partner_contact_id"] = json.RawMessage("null")
		}
		start, okStart := date(row, "start_date")
		end, okEnd := date(row, "end_date")
		if okStart && okEnd && end.Before(start) {
			continue
		}
		out = append(out, row)
	}
	return json.Marshal(out)
}
