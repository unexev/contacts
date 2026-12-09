package store

import (
	"encoding/json"
	"testing"
)

func TestSanitizePartnershipRows(t *testing.T) {
	in := json.RawMessage(`[
		{"contact_id":"c1","partnership_id":"ok","partner_name":"Laura","start_date":"2019-03-12","end_date":null,"partner_contact_id":"c2"},
		{"contact_id":"c1","partnership_id":"blank","partner_name":"  "},
		{"contact_id":"c1","partnership_id":"self","partner_name":"Yo","partner_contact_id":"c1"},
		{"contact_id":"c1","partnership_id":"impossible","partner_name":"X","start_date":"2019-02-30","end_date":"garbage"},
		{"contact_id":"c1","partnership_id":"reversed","partner_name":"Y","start_date":"2019-03-12","end_date":"2018-01-01"}
	]`)
	out, err := sanitizePartnershipRows(in)
	if err != nil {
		t.Fatal(err)
	}
	var rows []map[string]any
	if err := json.Unmarshal(out, &rows); err != nil {
		t.Fatal(err)
	}
	byID := map[string]map[string]any{}
	for _, r := range rows {
		byID[r["partnership_id"].(string)] = r
	}
	if len(rows) != 3 {
		t.Fatalf("got %d rows, want ok, self and impossible: %v", len(rows), rows)
	}
	if byID["ok"]["partner_contact_id"] != "c2" || byID["ok"]["start_date"] != "2019-03-12" {
		t.Errorf("a valid row must be left alone: %v", byID["ok"])
	}
	if byID["self"]["partner_contact_id"] != nil {
		t.Errorf("a link to the contact itself must be dropped: %v", byID["self"])
	}
	if byID["impossible"]["start_date"] != nil || byID["impossible"]["end_date"] != nil {
		t.Errorf("impossible dates must become null: %v", byID["impossible"])
	}
	if _, ok := byID["blank"]; ok {
		t.Error("a nameless row must be dropped")
	}
	if _, ok := byID["reversed"]; ok {
		t.Error("a row whose end is before its start must be dropped")
	}
}
