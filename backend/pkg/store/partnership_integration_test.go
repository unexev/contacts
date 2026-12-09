package store

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"contacts/pkg/migrate"
	"contacts/pkg/model"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Runs against a throwaway Postgres: TEST_DATABASE_URL=postgres://... go test ./pkg/store
func TestPartnershipsAgainstPostgres(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close) // registered first, so it runs after the row cleanup below
	if err := migrate.Apply(ctx, pool); err != nil {
		t.Fatal(err)
	}
	s := New(pool)
	const user = "u-partner-test"
	for _, id := range []string{"c1", "c2"} {
		if _, err := pool.Exec(ctx, `INSERT INTO contacts (user_id, contact_id, first_name, surname) VALUES ($1,$2,$3,'X') ON CONFLICT DO NOTHING`, user, id, id); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		pool.Exec(ctx, `DELETE FROM contact_partnerships WHERE user_id = $1`, user)
		pool.Exec(ctx, `DELETE FROM contacts WHERE user_id = $1`, user)
	})
	str := func(v string) *string { return &v }

	old, err := s.CreatePartnership(user, "c1", model.ContactPartnership{PartnerName: "Camila", StartDate: str("2015-06-01"), EndDate: str("2018-05-31")})
	if err != nil {
		t.Fatal(err)
	}
	cur, err := s.CreatePartnership(user, "c1", model.ContactPartnership{PartnerName: "Laura", PartnerContactID: str("c2"), StartDate: str("2019-03-12")})
	if err != nil {
		t.Fatal(err)
	}
	// the same person twice is two rows
	if _, err := s.CreatePartnership(user, "c1", model.ContactPartnership{PartnerName: "Camila", StartDate: str("2020-01-01"), EndDate: str("2020-06-01")}); err != nil {
		t.Fatal(err)
	}

	list, total, err := s.ListPartnerships(user, "c1", 50, 0)
	if err != nil {
		t.Fatal(err)
	}
	if total != 3 || len(list) != 3 {
		t.Fatalf("got %d/%d partnerships, want 3", len(list), total)
	}
	if list[0].PartnershipID != cur.PartnershipID {
		t.Errorf("current partner should come first, got %q", list[0].PartnerName)
	}
	if list[0].PartnerContactID == nil || *list[0].PartnerContactID != "c2" {
		t.Errorf("link to a live contact should be kept")
	}

	// the linked contact is deleted: name stays, link goes
	if _, err := pool.Exec(ctx, `UPDATE contacts SET deleted = 1 WHERE user_id = $1 AND contact_id = 'c2'`, user); err != nil {
		t.Fatal(err)
	}
	list, _, _ = s.ListPartnerships(user, "c1", 50, 0)
	if list[0].PartnerName != "Laura" || list[0].PartnerContactID != nil {
		t.Errorf("deleted linked contact: got name %q link %v", list[0].PartnerName, list[0].PartnerContactID)
	}

	if err := s.DeletePartnership(user, "c1", old.PartnershipID); err != nil {
		t.Fatal(err)
	}
	list, total, _ = s.ListPartnerships(user, "c1", 50, 0)
	if total != 2 || len(list) != 2 {
		t.Errorf("after delete got %d/%d, want 2", len(list), total)
	}

	// sync: an upsert from a device shows up in the pull, then its tombstone
	if err := s.UpsertPartnership(user, "c1", model.ContactPartnership{PartnershipID: "dev-1", PartnerName: "Eva", StartDate: str("2021-02-02")}); err != nil {
		t.Fatal(err)
	}
	pulled, err := s.SyncChanges(user, 0)
	if err != nil {
		t.Fatal(err)
	}
	var found *SyncRow[SyncPartnership]
	for i := range pulled.Partnerships {
		if pulled.Partnerships[i].Row.PartnershipID == "dev-1" {
			found = &pulled.Partnerships[i]
		}
	}
	if found == nil || found.Deleted || found.Row.PartnerName != "Eva" {
		t.Fatalf("pull did not return the pushed partnership: %+v", found)
	}
	if err := s.SoftDeleteEntity("contact_partnerships", "partnership_id", user, "c1", "dev-1"); err != nil {
		t.Fatal(err)
	}
	pulled, _ = s.SyncChanges(user, 0)
	for _, r := range pulled.Partnerships {
		if r.Row.PartnershipID == "dev-1" && !r.Deleted {
			t.Error("tombstone was not pulled as deleted")
		}
	}

	// import: a file with a partnership and a nameless one keeps only the first, and re-importing updates it
	file := map[string]json.RawMessage{
		"partnerships": json.RawMessage(`[
			{"user_id":"x","contact_id":"c1","partnership_id":"imp-1","partner_name":"Ines","start_date":"2010-01-01"},
			{"user_id":"x","contact_id":"c1","partnership_id":"imp-2","partner_name":"  "}]`),
	}
	res, err := s.ImportData(user, file)
	if err != nil {
		t.Fatal(err)
	}
	if r := res["partnerships"]; r.Created != 1 {
		t.Errorf("import result = %+v, want 1 created", r)
	}

	// anniversaries: only current partnerships that started in the month, for live contacts
	if _, err := pool.Exec(ctx, `UPDATE contacts SET deleted = 0 WHERE user_id = $1`, user); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreatePartnership(user, "c1", model.ContactPartnership{PartnerName: "Marzo", StartDate: str("2019-03-12")}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreatePartnership(user, "c2", model.ContactPartnership{PartnerName: "Marzo viejo", StartDate: str("2010-03-02"), EndDate: str("2012-01-01")}); err != nil {
		t.Fatal(err)
	}
	an, err := s.ListAnniversaries(user, 3)
	if err != nil {
		t.Fatal(err)
	}
	// Laura (created above) and Marzo are current; "Marzo viejo" ended and must not appear.
	if len(an) != 2 || an[0].ContactName != "c1 X" || an[0].PartnerName == "Marzo viejo" || an[1].PartnerName == "Marzo viejo" {
		t.Errorf("anniversaries in March = %+v, want only the two current ones", an)
	}
	if an, _ := s.ListAnniversaries(user, 4); len(an) != 0 {
		t.Errorf("anniversaries in April = %+v, want none", an)
	}

	// a malformed start date (it can only come from an import) must not break the endpoint
	if _, err := pool.Exec(ctx, `INSERT INTO contact_partnerships (user_id, contact_id, partnership_id, partner_name, start_date, updated_at) VALUES ($1, 'c1', 'bad-date', 'Mala', '2019-3-12x', 1)`, user); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ListAnniversaries(user, 3); err != nil {
		t.Errorf("a malformed start_date broke ListAnniversaries: %v", err)
	}
}
