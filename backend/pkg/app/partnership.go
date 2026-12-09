package app

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"contacts/pkg/auth"
	"contacts/pkg/model"

	"github.com/go-chi/chi/v5"
)

// normalizePartnership trims the name and turns blank optional fields into nil.
func normalizePartnership(p model.ContactPartnership) model.ContactPartnership {
	p.PartnerName = strings.TrimSpace(p.PartnerName)
	blank := func(s *string) *string {
		if s == nil || strings.TrimSpace(*s) == "" {
			return nil
		}
		v := strings.TrimSpace(*s)
		return &v
	}
	p.PartnerContactID, p.StartDate, p.EndDate, p.Notes = blank(p.PartnerContactID), blank(p.StartDate), blank(p.EndDate), blank(p.Notes)
	return p
}

// validatePartnership checks a partnership before it is stored. It expects the
// ContactID to be filled in.
func validatePartnership(p model.ContactPartnership) error {
	p = normalizePartnership(p)
	if p.PartnerName == "" {
		return errors.New("partner_name is required")
	}
	if p.PartnerContactID != nil && *p.PartnerContactID == p.ContactID {
		return errors.New("partner_contact_id cannot be the contact itself")
	}
	const layout = "2006-01-02"
	var start, end time.Time
	var err error
	if p.StartDate != nil {
		if start, err = time.Parse(layout, *p.StartDate); err != nil {
			return errors.New("start_date must be a valid YYYY-MM-DD date")
		}
	}
	if p.EndDate != nil {
		if end, err = time.Parse(layout, *p.EndDate); err != nil {
			return errors.New("end_date must be a valid YYYY-MM-DD date")
		}
		if p.StartDate != nil && end.Before(start) {
			return errors.New("end_date cannot be before start_date")
		}
	}
	return nil
}

// parsePartnershipPush reads and validates a partnership sent by a device.
func parsePartnershipPush(c pushChange) (model.ContactPartnership, error) {
	var p model.ContactPartnership
	if err := json.Unmarshal(c.Data, &p); err != nil {
		return p, errors.New("invalid partnership data")
	}
	p.PartnershipID, p.ContactID = c.ID, c.ContactID
	if err := validatePartnership(p); err != nil {
		return p, err
	}
	return normalizePartnership(p), nil
}

// parseAnniversaryMonth reads the month query parameter (1-12).
func parseAnniversaryMonth(s string) (int, error) {
	m, err := strconv.Atoi(s)
	if err != nil || m < 1 || m > 12 {
		return 0, errors.New("month must be an integer from 1 to 12")
	}
	return m, nil
}

func (a *App) getAnniversaries(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	month, err := parseAnniversaryMonth(r.URL.Query().Get("month"))
	if err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	items, err := a.store.ListAnniversaries(claims.UserID, month)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to get anniversaries")
		return
	}
	dataResp(w, http.StatusOK, items)
}

func (a *App) listPartnerships(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	limit, offset := parsePagination(r)
	items, total, err := a.store.ListPartnerships(claims.UserID, chi.URLParam(r, "id"), limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list partnerships")
		return
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createPartnership(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	var p model.ContactPartnership
	if err := decodeJSON(r, &p); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	p.ContactID = chi.URLParam(r, "id")
	if err := validatePartnership(p); err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	created, err := a.store.CreatePartnership(claims.UserID, p.ContactID, normalizePartnership(p))
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create partnership")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updatePartnership(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	var p model.ContactPartnership
	if err := decodeJSON(r, &p); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	p.UserID, p.ContactID, p.PartnershipID = claims.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "partnershipId")
	if err := validatePartnership(p); err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	p = normalizePartnership(p)
	if err := a.store.UpdatePartnership(claims.UserID, p.ContactID, p); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update partnership")
		return
	}
	dataResp(w, http.StatusOK, p)
}

func (a *App) deletePartnership(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	if err := a.store.DeletePartnership(claims.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "partnershipId")); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete partnership")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}
