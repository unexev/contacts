package store

import (
	"encoding/json"
	"reflect"
	"testing"
)

func unwrapped(t *testing.T, in string) []map[string]any {
	t.Helper()
	out, err := unwrapNullValues(json.RawMessage(in))
	if err != nil {
		t.Fatalf("unwrapNullValues(%s): %v", in, err)
	}
	var rows []map[string]any
	if err := json.Unmarshal(out, &rows); err != nil {
		t.Fatalf("result is not a JSON array of objects: %s", out)
	}
	return rows
}

// The export writes nullable child columns as sql.Null* objects; the import
// must read them back as plain values, not store the object as text.
func TestUnwrapNullValuesReadsSQLNullObjects(t *testing.T) {
	rows := unwrapped(t, `[{
		"phone_id":"p1","phone":"099",
		"label":{"String":"Trabajo","Valid":true},
		"issue_date":{"String":"","Valid":false},
		"children":{"Int64":2,"Valid":true},
		"unset":{"Int64":0,"Valid":false},
		"lat":{"Float64":-0.18,"Valid":true},
		"flag":{"Bool":true,"Valid":true}
	}]`)
	want := map[string]any{
		"phone_id": "p1", "phone": "099", "label": "Trabajo", "issue_date": nil,
		"children": float64(2), "unset": nil, "lat": -0.18, "flag": true,
	}
	if !reflect.DeepEqual(rows[0], want) {
		t.Errorf("got %v\nwant %v", rows[0], want)
	}
}

func TestUnwrapNullValuesKeepsPlainValues(t *testing.T) {
	rows := unwrapped(t, `[{"first_name":"ANA","birthdate":"1990-03-14","deceased":true,"children_count":null,"updated_at":1795214088936}]`)
	want := map[string]any{"first_name": "ANA", "birthdate": "1990-03-14", "deceased": true, "children_count": nil, "updated_at": float64(1795214088936)}
	if !reflect.DeepEqual(rows[0], want) {
		t.Errorf("got %v\nwant %v", rows[0], want)
	}
}

// Only objects shaped like a sql.Null* value are unwrapped.
func TestUnwrapNullValuesLeavesOtherObjectsAlone(t *testing.T) {
	rows := unwrapped(t, `[{"meta":{"Valid":true},"other":{"String":"x"},"mixed":{"String":"x","Valid":true,"extra":1}}]`)
	for _, k := range []string{"meta", "other", "mixed"} {
		if _, ok := rows[0][k].(map[string]any); !ok {
			t.Errorf("%s was unwrapped: %v", k, rows[0][k])
		}
	}
}

func TestUnwrapNullValuesKeepsLargeNumbersExact(t *testing.T) {
	out, err := unwrapNullValues(json.RawMessage(`[{"n":{"Int64":9007199254740993,"Valid":true}}]`))
	if err != nil {
		t.Fatal(err)
	}
	if got, want := string(out), `[{"n":9007199254740993}]`; got != want {
		t.Errorf("got %s want %s", got, want)
	}
}

func TestUnwrapNullValuesRejectsNonArrays(t *testing.T) {
	for _, in := range []string{`{}`, `"x"`, `[1]`, `[`} {
		if _, err := unwrapNullValues(json.RawMessage(in)); err == nil {
			t.Errorf("%s: expected an error", in)
		}
	}
}
