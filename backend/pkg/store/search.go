package store

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// searchTerm is one word of a contact search. A term the user already closed
// with a space is a complete word: "mari " must not match "Marianela".
type searchTerm struct {
	Text      string
	WholeWord bool
}

// parseSearchTerms splits the raw query into terms. Only the last term, when
// followed by a space, is a whole word; earlier terms stay partial matches so
// "mar andr" still finds "María Andrade".
func parseSearchTerms(search string) []searchTerm {
	fields := strings.Fields(search)
	if len(fields) == 0 {
		return nil
	}
	lastRune, _ := utf8.DecodeLastRuneInString(search)
	endsWithSpace := unicode.IsSpace(lastRune)
	terms := make([]searchTerm, len(fields))
	for i, f := range fields {
		last := i == len(fields)-1
		terms[i] = searchTerm{Text: f, WholeWord: last && endsWithSpace}
	}
	return terms
}

// wholeWordPattern builds a case-insensitive Postgres regex (used with ~*) that
// matches the term as a complete word inside a name.
func wholeWordPattern(term string) string {
	return `(^|\s)` + regexp.QuoteMeta(term) + `(\s|$)`
}

// maxAgeFilter keeps absurd values (age:>99999999999) from building dates
// outside the representable range; no contact is that old anyway.
const maxAgeFilter = 1000

// ageFilter is an `age:` / `edad:` term: an operator ("", ">", "<", ">=", "<=")
// and a number of years.
type ageFilter struct {
	Op    string
	Value int
}

// partnerFilter is a `pareja:` term (whoever was with a contact matching the
// words) or, when Shared, a `compartio:` term (whoever was with one of that
// contact's partners).
type partnerFilter struct {
	Shared bool
	Terms  []searchTerm
}

// searchPart is one `&`-separated piece of the query: an age filter, a partner
// filter or words. Every part must match, so `&` is an intersection.
type searchPart struct {
	Age     *ageFilter
	Partner *partnerFilter
	Terms   []searchTerm
}

var ageTermPattern = regexp.MustCompile(`(?i)^(?:age|edad):(>=|<=|>|<)?(\d+)$`)

var partnerTermPattern = regexp.MustCompile(`(?i)^(pareja|partner|compartio|compartió|shared):\s*(\S.*)$`)

// parseSearchQuery splits the query on `&` and classifies each part. A part
// that ends with a space keeps its "whole word" meaning for its last term.
func parseSearchQuery(search string) []searchPart {
	var parts []searchPart
	for _, raw := range strings.Split(search, "&") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if m := ageTermPattern.FindStringSubmatch(trimmed); m != nil {
			n := maxAgeFilter
			if len(m[2]) <= 4 { // longer numbers are above the cap anyway (and may overflow)
				n, _ = strconv.Atoi(m[2])
			}
			if n > maxAgeFilter {
				n = maxAgeFilter
			}
			parts = append(parts, searchPart{Age: &ageFilter{Op: m[1], Value: n}})
			continue
		}
		if m := partnerTermPattern.FindStringSubmatch(strings.TrimLeft(raw, " \t")); m != nil {
			shared := !strings.EqualFold(m[1], "pareja") && !strings.EqualFold(m[1], "partner")
			parts = append(parts, searchPart{Partner: &partnerFilter{Shared: shared, Terms: parseSearchTerms(m[2])}})
			continue
		}
		parts = append(parts, searchPart{Terms: parseSearchTerms(raw)})
	}
	return parts
}

const isoBirthdate = `c.birthdate ~ '^\d{4}-\d{2}-\d{2}$'`

// ageCondition expresses "age <op> N" as a comparison of the ISO birthdate
// with dates N years back from today. Strings of that fixed format sort like
// dates, so no cast runs and a malformed value can never raise an error.
// Contacts without a valid birthdate never match, like in the mobile app.
func ageCondition(f ageFilter, today time.Time, argIdx int) (string, []any, int) {
	cutoff := func(years int) string { return today.AddDate(-years, 0, 0).Format("2006-01-02") }
	switch f.Op {
	case ">": // older than N: already had the (N+1)th birthday
		return fmt.Sprintf("(%s AND c.birthdate <= $%d)", isoBirthdate, argIdx), []any{cutoff(f.Value + 1)}, argIdx + 1
	case ">=":
		return fmt.Sprintf("(%s AND c.birthdate <= $%d)", isoBirthdate, argIdx), []any{cutoff(f.Value)}, argIdx + 1
	case "<":
		return fmt.Sprintf("(%s AND c.birthdate > $%d)", isoBirthdate, argIdx), []any{cutoff(f.Value)}, argIdx + 1
	case "<=":
		return fmt.Sprintf("(%s AND c.birthdate > $%d)", isoBirthdate, argIdx), []any{cutoff(f.Value + 1)}, argIdx + 1
	default: // exactly N: had the Nth birthday but not the (N+1)th
		return fmt.Sprintf("(%s AND c.birthdate <= $%d AND c.birthdate > $%d)", isoBirthdate, argIdx, argIdx+1),
			[]any{cutoff(f.Value), cutoff(f.Value + 1)}, argIdx + 2
	}
}

// termCondition matches one word against the name, the keywords and the
// organizations (name, achievement, date) of a contact.
func termCondition(term searchTerm, argIdx int) (string, any) {
	op, pattern := "ILIKE", "%"+term.Text+"%"
	if term.WholeWord {
		op, pattern = "~*", wholeWordPattern(term.Text)
	}
	return fmt.Sprintf(`(c.first_name %[1]s $%[2]d OR c.middle_name %[1]s $%[2]d OR c.surname %[1]s $%[2]d`+
		` OR EXISTS (SELECT 1 FROM contact_keywords ck WHERE ck.user_id = c.user_id AND ck.contact_id = c.contact_id AND COALESCE(ck.deleted, 0) = 0 AND ck.keyword %[1]s $%[2]d)`+
		` OR EXISTS (SELECT 1 FROM contact_organizations co JOIN organizations o ON o.organization_id = co.organization_id`+
		` WHERE co.user_id = c.user_id AND co.contact_id = c.contact_id AND COALESCE(co.deleted, 0) = 0`+
		` AND (o.name %[1]s $%[2]d OR co.achievement %[1]s $%[2]d OR co.date %[1]s $%[2]d)))`, op, argIdx), pattern
}

// partnerLinks lists every partnership between two contacts in both directions
// (a was with b), whichever of the two it was written on.
const partnerLinks = `(SELECT user_id, contact_id AS a, partner_contact_id AS b FROM contact_partnerships` +
	` WHERE COALESCE(deleted, 0) = 0 AND COALESCE(partner_contact_id, '') <> ''` +
	` UNION ALL SELECT user_id, partner_contact_id, contact_id FROM contact_partnerships` +
	` WHERE COALESCE(deleted, 0) = 0 AND COALESCE(partner_contact_id, '') <> '')`

// partnerCondition keeps the partners of the contacts the words name or, when
// Shared, the partners of those partners (the named contacts left out).
func partnerCondition(f partnerFilter, argIdx int) (string, []any, int) {
	var match []string
	var args []any
	for _, term := range f.Terms {
		clause, arg := termCondition(term, argIdx)
		match, args = append(match, clause), append(args, arg)
		argIdx++
	}
	if len(match) == 0 {
		return "FALSE", nil, argIdx
	}
	// The inner `contacts c` shadows the outer one, so termCondition's columns refer to it.
	named := func(link string) string {
		return fmt.Sprintf("(SELECT c.contact_id FROM contacts c WHERE c.user_id = %s.user_id AND c.deleted = 0 AND %s)", link, strings.Join(match, " AND "))
	}
	if !f.Shared {
		return fmt.Sprintf("c.contact_id IN (SELECT l.b FROM %s l WHERE l.user_id = c.user_id AND l.a IN %s)", partnerLinks, named("l")), args, argIdx
	}
	return fmt.Sprintf("c.contact_id IN (SELECT l2.b FROM %[1]s l1 JOIN %[1]s l2 ON l2.user_id = l1.user_id AND l2.a = l1.b"+
		" WHERE l1.user_id = c.user_id AND l1.a IN %[2]s AND l2.b NOT IN %[2]s)", partnerLinks, named("l1")), args, argIdx
}

// searchConditions turns the raw search box text into WHERE conditions (all
// ANDed) and their arguments, numbering placeholders from argIdx.
func searchConditions(search string, today time.Time, argIdx int) (clauses []string, args []any, next int) {
	for _, part := range parseSearchQuery(search) {
		if part.Age != nil {
			clause, a, n := ageCondition(*part.Age, today, argIdx)
			clauses, args, argIdx = append(clauses, clause), append(args, a...), n
			continue
		}
		if part.Partner != nil {
			clause, a, n := partnerCondition(*part.Partner, argIdx)
			clauses, args, argIdx = append(clauses, clause), append(args, a...), n
			continue
		}
		for _, term := range part.Terms {
			clause, arg := termCondition(term, argIdx)
			clauses, args = append(clauses, clause), append(args, arg)
			argIdx++
		}
	}
	return clauses, args, argIdx
}
