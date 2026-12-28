package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/docvalidate"
	"contacts/pkg/model"
	"github.com/go-chi/chi/v5"
	"net/http"
	"strings"
)

type bankRequest struct {
	BankName      string `json:"bank_name"`
	AccountNumber string `json:"account_number"`
	AccountType   string `json:"account_type"`
	Label         string `json:"label"`
}

type cardRequest struct {
	DocType     string `json:"doc_type"`
	CardNumber  string `json:"card_number"`
	IssueDate   string `json:"issue_date"`
	ExpiryDate  string `json:"expiry_date"`
	CountryCode string `json:"country_code"`
}

type nationalityRequest struct {
	CountryCode string `json:"country_code"`
	AcquiredAt  string `json:"acquired_at"`
	Note        string `json:"note"`
}

// --- locations ---

func (a *App) listLocations(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	limit, offset := parsePagination(r)
	items, total, err := a.store.ListLocations(claims.UserID, chi.URLParam(r, "id"), limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list locations")
		return
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createLocation(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	var location model.ContactLocation
	if err := decodeJSON(r, &location); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	created, err := a.store.CreateLocation(claims.UserID, chi.URLParam(r, "id"), location)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create location")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateLocation(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	var location model.ContactLocation
	if err := decodeJSON(r, &location); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	contactID, locationID := chi.URLParam(r, "id"), chi.URLParam(r, "locationId")
	location.UserID, location.ContactID, location.LocationID = claims.UserID, contactID, locationID
	if err := a.store.UpdateLocation(claims.UserID, contactID, location); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update location")
		return
	}
	dataResp(w, http.StatusOK, location)
}

func (a *App) deleteLocation(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	if err := a.store.DeleteLocation(claims.UserID, chi.URLParam(r, "id"), chi.URLParam(r, "locationId")); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete location")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- nationalities ---

func (a *App) listNationalities(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)
	items, total, err := a.store.ListNationalities(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list nationalities")
		return
	}
	if items == nil {
		items = []model.ContactNationality{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createNationality(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	var req nationalityRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(req.CountryCode) == "" {
		errResp(w, http.StatusBadRequest, "country_code is required")
		return
	}
	n := model.ContactNationality{
		CountryCode: strings.ToUpper(strings.TrimSpace(req.CountryCode)),
		AcquiredAt:  nullString(req.AcquiredAt),
		Note:        nullString(req.Note),
	}
	created, err := a.store.CreateNationality(claims.UserID, contactID, n)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create nationality")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateNationality(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	nationalityID := chi.URLParam(r, "nationalityId")
	var req nationalityRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	n := model.ContactNationality{
		UserID:        claims.UserID,
		ContactID:     contactID,
		NationalityID: nationalityID,
		CountryCode:   strings.ToUpper(strings.TrimSpace(req.CountryCode)),
		AcquiredAt:    nullString(req.AcquiredAt),
		Note:          nullString(req.Note),
	}
	if err := a.store.UpdateNationality(claims.UserID, contactID, n); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update nationality")
		return
	}
	dataResp(w, http.StatusOK, n)
}

func (a *App) deleteNationality(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	nationalityID := chi.URLParam(r, "nationalityId")
	if err := a.store.DeleteNationality(claims.UserID, contactID, nationalityID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete nationality")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- cards ---

func (a *App) listCards(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListCards(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list cards")
		return
	}
	if items == nil {
		items = []model.IdentityCard{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createCard(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req cardRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	docType := strings.TrimSpace(req.DocType)
	countryCode := strings.ToUpper(strings.TrimSpace(req.CountryCode))
	normalizedNumber, err := docvalidate.Validate(countryCode, docType, req.CardNumber)
	if err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	c := model.IdentityCard{
		DocType:     docType,
		CardNumber:  normalizedNumber,
		IssueDate:   nullString(req.IssueDate),
		ExpiryDate:  nullString(req.ExpiryDate),
		CountryCode: nullString(countryCode),
	}

	created, err := a.store.CreateCard(claims.UserID, contactID, c)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create card")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateCard(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	cardID := chi.URLParam(r, "cardId")

	var req cardRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	docType := strings.TrimSpace(req.DocType)
	countryCode := strings.ToUpper(strings.TrimSpace(req.CountryCode))
	normalizedNumber, err := docvalidate.Validate(countryCode, docType, req.CardNumber)
	if err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	c := model.IdentityCard{
		UserID:      claims.UserID,
		ContactID:   contactID,
		CardID:      cardID,
		DocType:     docType,
		CardNumber:  normalizedNumber,
		IssueDate:   nullString(req.IssueDate),
		ExpiryDate:  nullString(req.ExpiryDate),
		CountryCode: nullString(countryCode),
	}

	if err := a.store.UpdateCard(claims.UserID, contactID, c); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update card")
		return
	}
	dataResp(w, http.StatusOK, c)
}

func (a *App) deleteCard(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	cardID := chi.URLParam(r, "cardId")

	if err := a.store.DeleteCard(claims.UserID, contactID, cardID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete card")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- bank accounts ---

func (a *App) listBankAccounts(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListBankAccounts(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list bank accounts")
		return
	}
	if items == nil {
		items = []model.ContactBankAccount{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createBankAccount(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req bankRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if strings.TrimSpace(req.AccountNumber) == "" {
		errResp(w, http.StatusBadRequest, "account_number is required")
		return
	}
	b := model.ContactBankAccount{
		BankName:      nullString(req.BankName),
		AccountNumber: strings.TrimSpace(req.AccountNumber),
		AccountType:   nullString(req.AccountType),
		Label:         nullString(req.Label),
	}

	created, err := a.store.CreateBankAccount(claims.UserID, contactID, b)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create bank account")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateBankAccount(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	bankAccountID := chi.URLParam(r, "bankAccountId")

	var req bankRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	b := model.ContactBankAccount{
		UserID:        claims.UserID,
		ContactID:     contactID,
		BankAccountID: bankAccountID,
		BankName:      nullString(req.BankName),
		AccountNumber: strings.TrimSpace(req.AccountNumber),
		AccountType:   nullString(req.AccountType),
		Label:         nullString(req.Label),
	}

	if err := a.store.UpdateBankAccount(claims.UserID, contactID, b); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update bank account")
		return
	}
	dataResp(w, http.StatusOK, b)
}

func (a *App) deleteBankAccount(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	bankAccountID := chi.URLParam(r, "bankAccountId")

	if err := a.store.DeleteBankAccount(claims.UserID, contactID, bankAccountID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete bank account")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}
