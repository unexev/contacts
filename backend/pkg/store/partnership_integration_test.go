package store

import (
	"context"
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
	defer pool.Close()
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
}
