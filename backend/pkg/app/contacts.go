package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"database/sql"
	"errors"
	"github.com/go-chi/chi/v5"
	"log"
	"net/http"
	"strconv"
	"strings"
)

// --- contacts ---

type ContactFilters struct {
	Search           string
	Gender           string
	HasBirthday      *bool
	HasIDCard        *bool
	HasOrganization  *bool
	HasMaritalStatus *bool
	HasPhone         *bool
	// "" = no filter, "NONE" = unknown, otherwise one of relationshipStatuses.
	RelationshipStatus string
	HasChildren        *bool
	StatusID           string
	OrganizationID     string
}

// relationshipStatuses are the stored values of contacts.relationship_status.
var relationshipStatuses = map[string]bool{"SINGLE": true, "PARTNERED": true, "COHABITING": true}

const maxChildrenCount = 50

// parseRelationshipStatusFilter normalizes the relationship_status query param;
// unrecognized values disable the filter.
func parseRelationshipStatusFilter(s string) string {
	v := strings.ToUpper(strings.TrimSpace(s))
	if v == "NONE" || relationshipStatuses[v] {
		return v
	}
	return ""
}

// parseRelationshipInput validates the relationship_status and children_count
// request fields. A nil or blank value means unknown and is stored as NULL.
func parseRelationshipInput(status *string, children *int) (sql.NullString, sql.NullInt64, error) {
	var ns sql.NullString
	if status != nil {
		v := strings.ToUpper(strings.TrimSpace(*status))
		if v != "" {
			if !relationshipStatuses[v] {
				return ns, sql.NullInt64{}, errors.New("relationship_status must be SINGLE, PARTNERED, COHABITING or null")
			}
			ns = sql.NullString{String: v, Valid: true}
		}
	}
	var nc sql.NullInt64
	if children != nil {
		if *children < 0 || *children > maxChildrenCount {
			return ns, nc, errors.New("children_count must be null or between 0 and " + strconv.Itoa(maxChildrenCount))
		}
		nc = sql.NullInt64{Int64: int64(*children), Valid: true}
	}
	return ns, nc, nil
}

func parseBoolPtr(s string) *bool {
	switch s {
	case "true", "1", "yes":
		v := true
		return &v
	case "false", "0", "no":
		v := false
		return &v
	default:
		return nil
	}
}

func (a *App) listContacts(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	limit, offset := parsePagination(r)

	filters := contactFiltersFromQuery(r)

	contacts, total, err := a.store.ListContacts(claims.UserID, filters.Search, filters.Gender,
		filters.HasBirthday, filters.HasIDCard, filters.HasOrganization, filters.HasMaritalStatus, filters.HasPhone,
		filters.RelationshipStatus, filters.HasChildren, filters.StatusID,
		limit, offset, filters.OrganizationID)
	if err != nil {
		log.Printf("listContacts error: user=%s search=%q err=%v", claims.UserID, filters.Search, err)
		errResp(w, http.StatusInternalServerError, "failed to list contacts")
		return
	}
	if contacts == nil {
		contacts = []model.Contact{}
	}
	a.signContactPhotos(r.Context(), contacts)
	paginatedResp(w, http.StatusOK, contacts, total, limit, offset)
}

func (a *App) createContact(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	var req struct {
		FirstName          string  `json:"first_name"`
		MiddleName         string  `json:"middle_name"`
		Surname            string  `json:"surname"`
		Birthdate          string  `json:"birthdate"`
		Gender             string  `json:"gender"`
		StatusID           string  `json:"status_id"`
		Deceased           bool    `json:"deceased"`
		RelationshipStatus *string `json:"relationship_status"`
		ChildrenCount      *int    `json:"children_count"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	relStatus, children, err := parseRelationshipInput(req.RelationshipStatus, req.ChildrenCount)
	if err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	c := model.Contact{
		FirstName:          strings.ToUpper(strings.TrimSpace(req.FirstName)),
		Surname:            strings.ToUpper(strings.TrimSpace(req.Surname)),
		MiddleName:         nullString(strings.ToUpper(req.MiddleName)),
		Birthdate:          nullString(req.Birthdate),
		Gender:             nullString(req.Gender),
		StatusID:           nullString(req.StatusID),
		RelationshipStatus: relStatus,
		ChildrenCount:      children,
		Deceased:           req.Deceased,
	}

	created, err := a.store.CreateContact(claims.UserID, c)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create contact")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) getContact(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	c, err := a.store.GetContactFull(claims.UserID, contactID)
	if err != nil {
		errResp(w, http.StatusNotFound, "contact not found")
		return
	}
	// photo_path is internal; expose only a signed URL.
	path, _ := c["photo_path"].(string)
	delete(c, "photo_path")
	if path != "" {
		sc := []model.Contact{{ContactID: contactID, PhotoPath: path}}
		a.signContactPhotos(r.Context(), sc)
		if sc[0].PhotoURL != "" {
			c["photo_url"] = sc[0].PhotoURL
		}
	}
	dataResp(w, http.StatusOK, c)
}

func (a *App) updateContact(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req struct {
		FirstName          string  `json:"first_name"`
		MiddleName         string  `json:"middle_name"`
		Surname            string  `json:"surname"`
		Birthdate          string  `json:"birthdate"`
		Gender             string  `json:"gender"`
		StatusID           string  `json:"status_id"`
		Deceased           bool    `json:"deceased"`
		RelationshipStatus *string `json:"relationship_status"`
		ChildrenCount      *int    `json:"children_count"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	relStatus, children, err := parseRelationshipInput(req.RelationshipStatus, req.ChildrenCount)
	if err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	c := model.Contact{
		UserID: claims.UserID, ContactID: contactID,
		RelationshipStatus: relStatus,
		ChildrenCount:      children,
		FirstName:          strings.ToUpper(strings.TrimSpace(req.FirstName)), Surname: strings.ToUpper(strings.TrimSpace(req.Surname)),
		MiddleName: nullString(strings.ToUpper(req.MiddleName)),
		Birthdate:  nullString(req.Birthdate),
		Gender:     nullString(req.Gender),
		StatusID:   nullString(req.StatusID),
		Deceased:   req.Deceased,
	}

	if err := a.store.UpdateContact(claims.UserID, c); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update contact")
		return
	}
	dataResp(w, http.StatusOK, c)
}

func (a *App) deleteContact(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var photoPath string
	if a.photos != nil {
		if c, err := a.store.GetContact(claims.UserID, contactID); err == nil {
			photoPath = c.PhotoPath
		}
	}
	if err := a.store.DeleteContact(claims.UserID, contactID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete contact")
		return
	}
	if photoPath != "" {
		// Best effort: the contact is already gone, so a leftover object must not fail the request.
		if err := a.photos.Delete(r.Context(), photoPath); err != nil {
			log.Printf("deleteContact photo cleanup error: user=%s contact=%s err=%v", claims.UserID, contactID, err)
		}
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- birthdays ---

func (a *App) getBirthdays(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	monthStr := r.URL.Query().Get("month")
	yearStr := r.URL.Query().Get("year")

	if monthStr == "" || yearStr == "" {
		errResp(w, http.StatusBadRequest, "month and year query parameters are required")
		return
	}

	month, err := strconv.Atoi(monthStr)
	if err != nil {
		errResp(w, http.StatusBadRequest, "month must be a valid integer")
		return
	}
	year, err := strconv.Atoi(yearStr)
	if err != nil {
		errResp(w, http.StatusBadRequest, "year must be a valid integer")
		return
	}

	limit, offset := parsePagination(r)

	contacts, total, err := a.store.GetBirthdaysThisMonth(claims.UserID, month, year, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to get birthdays")
		return
	}
	if contacts == nil {
		contacts = []model.Contact{}
	}
	paginatedResp(w, http.StatusOK, contacts, total, limit, offset)
}
