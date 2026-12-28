package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"github.com/go-chi/chi/v5"
	"net/http"
)

// --- relationships ---

func (a *App) listRelationships(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListRelationships(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list relationships")
		return
	}
	if items == nil {
		items = []model.ContactRelationship{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createRelationship(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var rel model.ContactRelationship
	if err := decodeJSON(r, &rel); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}

	created, err := a.store.CreateRelationship(claims.UserID, contactID, rel)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create relationship")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) deleteRelationship(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	relatedContactID := chi.URLParam(r, "relatedContactId")

	// The store's DeleteRelationship requires a typeID. We'll accept it from query param.
	typeID := r.URL.Query().Get("typeId")
	if typeID == "" {
		errResp(w, http.StatusBadRequest, "typeId query parameter is required")
		return
	}

	if err := a.store.DeleteRelationship(claims.UserID, contactID, relatedContactID, typeID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete relationship")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}
