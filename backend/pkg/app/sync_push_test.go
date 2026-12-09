package app

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestParseRelationshipDelete(t *testing.T) {
	cases := []struct {
		name        string
		change      pushChange
		wantRelated string
		wantType    string
		wantErr     bool
	}{
		{name: "with type", change: pushChange{ContactID: "c1", ID: "c2", Data: json.RawMessage(`{"type_id":"hermano"}`)}, wantRelated: "c2", wantType: "hermano"},
		{name: "without data removes every type", change: pushChange{ContactID: "c1", ID: "c2"}, wantRelated: "c2"},
		{name: "null data", change: pushChange{ContactID: "c1", ID: "c2", Data: json.RawMessage(`null`)}, wantRelated: "c2"},
		{name: "missing contact", change: pushChange{ID: "c2"}, wantErr: true},
		{name: "missing related contact", change: pushChange{ContactID: "c1"}, wantErr: true},
		{name: "bad data", change: pushChange{ContactID: "c1", ID: "c2", Data: json.RawMessage(`[1]`)}, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			related, typeID, err := parseRelationshipDelete(tc.change)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tc.wantErr)
			}
			if related != tc.wantRelated || typeID != tc.wantType {
				t.Errorf("got (%q, %q), want (%q, %q)", related, typeID, tc.wantRelated, tc.wantType)
			}
		})
	}
}

func TestParsePartnershipPush(t *testing.T) {
	cases := []struct {
		name    string
		change  pushChange
		wantErr string
	}{
		{"empty name", pushChange{ID: "p1", ContactID: "c1", Data: json.RawMessage(`{"partner_name":""}`)}, "partner_name"},
		{"end before start", pushChange{ID: "p1", ContactID: "c1", Data: json.RawMessage(`{"partner_name":"Ana","start_date":"2019-03-12","end_date":"2018-01-01"}`)}, "end_date"},
		{"linked to itself", pushChange{ID: "p1", ContactID: "c1", Data: json.RawMessage(`{"partner_name":"Ana","partner_contact_id":"c1"}`)}, "partner_contact_id"},
		{"not an object", pushChange{ID: "p1", ContactID: "c1", Data: json.RawMessage(`[1]`)}, "invalid partnership data"},
		{"valid", pushChange{ID: "p1", ContactID: "c1", Data: json.RawMessage(`{"partner_name":" Ana ","start_date":"2019-03-12","end_date":null}`)}, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p, err := parsePartnershipPush(tc.change)
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("err = %v, want it to contain %q", err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error %v", err)
			}
			if p.PartnershipID != "p1" || p.ContactID != "c1" || p.PartnerName != "Ana" || p.EndDate != nil {
				t.Errorf("got %+v, want id p1, contact c1, name trimmed, no end date", p)
			}
		})
	}
}
