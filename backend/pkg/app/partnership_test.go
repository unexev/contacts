package app

import (
	"strings"
	"testing"

	"contacts/pkg/model"
)

func TestValidatePartnership(t *testing.T) {
	s := func(v string) *string { return &v }
	cases := []struct {
		name    string
		p       model.ContactPartnership
		wantErr string
	}{
		{"empty name", model.ContactPartnership{ContactID: "c1", PartnerName: ""}, "partner_name"},
		{"blank name", model.ContactPartnership{ContactID: "c1", PartnerName: "   "}, "partner_name"},
		{"end before start", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", StartDate: s("2019-03-12"), EndDate: s("2018-01-01")}, "end_date"},
		{"impossible date", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", StartDate: s("2019-13-40")}, "start_date"},
		{"linked to itself", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", PartnerContactID: s("c1")}, "partner_contact_id"},
		{"name only", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana"}, ""},
		{"start without end", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", StartDate: s("2019-03-12")}, ""},
		{"start equals end", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", StartDate: s("2019-03-12"), EndDate: s("2019-03-12")}, ""},
		{"empty date strings are unset", model.ContactPartnership{ContactID: "c1", PartnerName: "Ana", StartDate: s(""), EndDate: s("")}, ""},
	}
	for _, c := range cases {
		err := validatePartnership(c.p)
		if c.wantErr == "" {
			if err != nil {
				t.Errorf("%s: unexpected error %v", c.name, err)
			}
			continue
		}
		if err == nil || !strings.Contains(err.Error(), c.wantErr) {
			t.Errorf("%s: got %v, want error containing %q", c.name, err, c.wantErr)
		}
	}
}

func TestParseAnniversaryMonth(t *testing.T) {
	for in, want := range map[string]int{"1": 1, "3": 3, "12": 12} {
		got, err := parseAnniversaryMonth(in)
		if err != nil || got != want {
			t.Errorf("parseAnniversaryMonth(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"", "0", "13", "-1", "x", "3.5"} {
		if _, err := parseAnniversaryMonth(in); err == nil {
			t.Errorf("parseAnniversaryMonth(%q) should fail", in)
		}
	}
}
