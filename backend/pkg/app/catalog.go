package app

import (
	"contacts/pkg/model"
	"net/http"
)

// --- catalogs ---

func (a *App) listMaritalStatuses(w http.ResponseWriter, r *http.Request) {
	items, err := a.store.ListMaritalStatuses()
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list marital statuses")
		return
	}
	if items == nil {
		items = []model.MaritalStatus{}
	}
	dataResp(w, http.StatusOK, items)
}

func (a *App) listRelationshipTypes(w http.ResponseWriter, r *http.Request) {
	items, err := a.store.ListRelationshipTypes()
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list relationship types")
		return
	}
	if items == nil {
		items = []model.RelationshipType{}
	}
	dataResp(w, http.StatusOK, items)
}
