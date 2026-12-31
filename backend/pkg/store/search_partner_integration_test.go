package store

import (
	"context"
	"os"
	"sort"
	"testing"

	"contacts/pkg/migrate"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Runs against a throwaway Postgres: TEST_DATABASE_URL=postgres://... go test ./pkg/store
func TestPartnerSearchAgainstPostgres(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := migrate.Apply(ctx, pool); err != nil {
		t.Fatal(err)
	}
	s := New(pool)
	const user = "u-partner-search"
	// Juan was with Ana and with Maria (written on Maria's side); Ana was also with Pedro; Luis is no one's
	for _, name := range []string{"ANA", "JUAN", "MARIA", "PEDRO", "LUIS"} {
		if _, err := pool.Exec(ctx, `INSERT INTO contacts (user_id, contact_id, first_name, surname) VALUES ($1,$2,$2,'X')`, user, name); err != nil {
			t.Fatal(err)
		}
	}
	for i, l := range [][2]string{{"ANA", "JUAN"}, {"MARIA", "JUAN"}, {"ANA", "PEDRO"}} {
		if _, err := pool.Exec(ctx, `INSERT INTO contact_partnerships (user_id, partnership_id, contact_id, partner_name, partner_contact_id) VALUES ($1,$2,$3,$4,$4)`,
			user, string(rune('a'+i)), l[0], l[1]); err != nil {
			t.Fatal(err)
		}
	}
	// a partner typed as a name only links no one
	if _, err := pool.Exec(ctx, `INSERT INTO contact_partnerships (user_id, partnership_id, contact_id, partner_name) VALUES ($1,'z','LUIS','Carla')`, user); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Exec(ctx, `DELETE FROM contact_partnerships WHERE user_id = $1`, user)
		pool.Exec(ctx, `DELETE FROM contacts WHERE user_id = $1`, user)
	})

	for _, c := range []struct {
		search string
		want   []string
	}{
		{"pareja:juan", []string{"ANA", "MARIA"}},
		{"pareja:ana", []string{"JUAN", "PEDRO"}},
		{"compartio:ana", []string{"MARIA"}}, // through Juan; Ana herself left out
		{"compartió:maria", []string{"ANA"}},
		{"compartio:juan", []string{"PEDRO"}}, // Pedro shares Ana with Juan
		{"compartio:pedro", []string{"JUAN"}},
		{"pareja:luis", []string{}},
		{"pareja:ana & ped", []string{"PEDRO"}},
	} {
		list, _, err := s.ListContacts(user, c.search, "", nil, nil, nil, nil, nil, "", nil, "", 50, 0)
		if err != nil {
			t.Fatalf("%q: %v", c.search, err)
		}
		got := []string{}
		for _, ct := range list {
			got = append(got, ct.ContactID)
		}
		sort.Strings(got)
		if len(got) != len(c.want) || (len(got) > 0 && !equalStrings(got, c.want)) {
			t.Errorf("%q: got %v, want %v", c.search, got, c.want)
		}
	}
}

func equalStrings(a, b []string) bool {
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
