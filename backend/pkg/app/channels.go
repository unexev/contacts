package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"github.com/go-chi/chi/v5"
	"net/http"
	"strings"
)

type phoneRequest struct {
	Phone     string `json:"phone"`
	Label     string `json:"label"`
	IsActive  *bool  `json:"is_active"`
	CreatedAt *int64 `json:"created_at"`
}

type emailRequest struct {
	Email string `json:"email"`
	Label string `json:"label"`
}

type urlRequest struct {
	URL   string `json:"url"`
	Label string `json:"label"`
}

// --- phones ---

func (a *App) listPhones(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListPhones(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list phones")
		return
	}
	if items == nil {
		items = []model.ContactPhone{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createPhone(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req phoneRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(req.Phone) == "" {
		errResp(w, http.StatusBadRequest, "phone is required")
		return
	}
	p := model.ContactPhone{
		Phone:     strings.TrimSpace(req.Phone),
		Label:     nullString(req.Label),
		IsActive:  boolOrDefault(req.IsActive, true),
		CreatedAt: 0,
	}
	if req.CreatedAt != nil {
		p.CreatedAt = *req.CreatedAt
	}

	created, err := a.store.CreatePhone(claims.UserID, contactID, p)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create phone")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updatePhone(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	phoneID := chi.URLParam(r, "phoneId")

	var req phoneRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	p := model.ContactPhone{
		UserID:    claims.UserID,
		ContactID: contactID,
		PhoneID:   phoneID,
		Phone:     strings.TrimSpace(req.Phone),
		Label:     nullString(req.Label),
		IsActive:  boolOrDefault(req.IsActive, false),
	}

	if err := a.store.UpdatePhone(claims.UserID, contactID, p); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update phone")
		return
	}
	dataResp(w, http.StatusOK, p)
}

func (a *App) deletePhone(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	phoneID := chi.URLParam(r, "phoneId")

	if err := a.store.DeletePhone(claims.UserID, contactID, phoneID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete phone")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- emails ---

func (a *App) listEmails(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListEmails(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list emails")
		return
	}
	if items == nil {
		items = []model.ContactEmail{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createEmail(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req emailRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(req.Email) == "" {
		errResp(w, http.StatusBadRequest, "email is required")
		return
	}
	e := model.ContactEmail{
		Email: strings.TrimSpace(req.Email),
		Label: nullString(req.Label),
	}

	created, err := a.store.CreateEmail(claims.UserID, contactID, e)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create email")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateEmail(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	emailID := chi.URLParam(r, "emailId")

	var req emailRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	e := model.ContactEmail{
		UserID:    claims.UserID,
		ContactID: contactID,
		EmailID:   emailID,
		Email:     strings.TrimSpace(req.Email),
		Label:     nullString(req.Label),
	}

	if err := a.store.UpdateEmail(claims.UserID, contactID, e); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update email")
		return
	}
	dataResp(w, http.StatusOK, e)
}

func (a *App) deleteEmail(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	emailID := chi.URLParam(r, "emailId")

	if err := a.store.DeleteEmail(claims.UserID, contactID, emailID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete email")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- urls ---

func (a *App) listURLs(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListUrls(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list urls")
		return
	}
	if items == nil {
		items = []model.ContactUrl{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createURL(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req urlRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(req.URL) == "" {
		errResp(w, http.StatusBadRequest, "url is required")
		return
	}
	u := model.ContactUrl{
		URL:   strings.TrimSpace(req.URL),
		Label: nullString(req.Label),
	}

	created, err := a.store.CreateUrl(claims.UserID, contactID, u)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create url")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateURL(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	urlID := chi.URLParam(r, "urlId")

	var req urlRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	u := model.ContactUrl{
		UserID:    claims.UserID,
		ContactID: contactID,
		URLID:     urlID,
		URL:       strings.TrimSpace(req.URL),
		Label:     nullString(req.Label),
	}

	if err := a.store.UpdateUrl(claims.UserID, contactID, u); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update url")
		return
	}
	dataResp(w, http.StatusOK, u)
}

func (a *App) deleteURL(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	urlID := chi.URLParam(r, "urlId")

	if err := a.store.DeleteUrl(claims.UserID, contactID, urlID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete url")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}
