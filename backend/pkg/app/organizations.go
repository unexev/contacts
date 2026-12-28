package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"contacts/pkg/store"
	"errors"
	"github.com/go-chi/chi/v5"
	"net/http"
	"strings"
)

// --- contact organizations ---

func (a *App) listContactOrganizations(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListOrganizations(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list contact organizations")
		return
	}
	if items == nil {
		items = []model.ContactOrganization{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createContactOrganization(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req struct {
		OrganizationID string `json:"organization_id"`
		Achievement    string `json:"achievement"`
		Date           string `json:"date"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	co := model.ContactOrganization{
		OrganizationID: strings.TrimSpace(req.OrganizationID),
		Achievement:    nullString(req.Achievement),
		Date:           nullString(req.Date),
	}

	created, err := a.store.CreateOrganization(claims.UserID, contactID, co)
	if err != nil {
		if errors.Is(err, store.ErrOrganizationNotOwned) {
			errResp(w, http.StatusBadRequest, "organization not found")
			return
		}
		errResp(w, http.StatusInternalServerError, "failed to create contact organization")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateContactOrganization(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	organizationID := chi.URLParam(r, "organizationId")

	var req struct {
		Achievement string `json:"achievement"`
		Date        string `json:"date"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	co := model.ContactOrganization{
		UserID:         claims.UserID,
		ContactID:      contactID,
		OrganizationID: organizationID,
		Achievement:    nullString(req.Achievement),
		Date:           nullString(req.Date),
	}

	if err := a.store.UpdateOrganization(claims.UserID, contactID, co); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update contact organization")
		return
	}
	dataResp(w, http.StatusOK, co)
}

func (a *App) deleteContactOrganization(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	organizationID := chi.URLParam(r, "organizationId")

	if err := a.store.DeleteOrganization(claims.UserID, contactID, organizationID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete contact organization")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

func (a *App) listOrganizations(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)

	items, err := a.store.ListOrganizationsByUser(claims.UserID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list organizations")
		return
	}
	if items == nil {
		items = []model.Organization{}
	}
	dataResp(w, http.StatusOK, items)
}

func (a *App) createOrganization(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)

	var req struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Name == "" {
		errResp(w, http.StatusBadRequest, "name is required")
		return
	}

	o, err := a.store.CreateOrganizationForUser(claims.UserID, req.Name)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create organization")
		return
	}
	dataResp(w, http.StatusCreated, o)
}

func (a *App) listOrganizationAchievements(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	organizationID := strings.TrimSpace(r.URL.Query().Get("organizationId"))

	items, err := a.store.ListAchievementsByUser(claims.UserID, organizationID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list achievements")
		return
	}
	if items == nil {
		items = []string{}
	}
	dataResp(w, http.StatusOK, items)
}
