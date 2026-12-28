package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"contacts/pkg/noteval"
	"github.com/go-chi/chi/v5"
	"net/http"
)

// --- notes ---

func (a *App) listNotes(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListNotes(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list notes")
		return
	}
	if items == nil {
		items = []model.ContactNote{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createNote(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var n model.ContactNote
	if err := decodeJSON(r, &n); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	n.Note = noteval.NormalizeNote(n.Note)
	if err := noteval.ValidateNoteLength(n.Note); err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	count, err := a.store.CountNotes(claims.UserID, contactID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create note")
		return
	}
	if err := noteval.ValidateNoteCount(count); err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}

	created, err := a.store.CreateNote(claims.UserID, contactID, n)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create note")
		return
	}
	dataResp(w, http.StatusCreated, created)
}

func (a *App) updateNote(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	noteID := chi.URLParam(r, "noteId")

	var n model.ContactNote
	if err := decodeJSON(r, &n); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	n.Note = noteval.NormalizeNote(n.Note)
	if err := noteval.ValidateNoteLength(n.Note); err != nil {
		errResp(w, http.StatusBadRequest, err.Error())
		return
	}
	n.UserID = claims.UserID
	n.ContactID = contactID
	n.NoteID = noteID

	if err := a.store.UpdateNote(claims.UserID, contactID, n); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to update note")
		return
	}
	dataResp(w, http.StatusOK, n)
}

func (a *App) deleteNote(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	noteID := chi.URLParam(r, "noteId")

	if err := a.store.DeleteNote(claims.UserID, contactID, noteID); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete note")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}

// --- keywords ---

func (a *App) listKeywords(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	limit, offset := parsePagination(r)

	items, total, err := a.store.ListKeywords(claims.UserID, contactID, limit, offset)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to list keywords")
		return
	}
	if items == nil {
		items = []model.ContactKeyword{}
	}
	paginatedResp(w, http.StatusOK, items, total, limit, offset)
}

func (a *App) createKeyword(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")

	var req struct {
		Keyword string `json:"keyword"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Keyword == "" {
		errResp(w, http.StatusBadRequest, "keyword is required")
		return
	}

	if err := a.store.AddKeyword(claims.UserID, contactID, req.Keyword); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to create keyword")
		return
	}
	dataResp(w, http.StatusCreated, model.ContactKeyword{
		UserID:    claims.UserID,
		ContactID: contactID,
		Keyword:   req.Keyword,
	})
}

func (a *App) deleteKeyword(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	contactID := chi.URLParam(r, "id")
	keyword := chi.URLParam(r, "keyword")

	if err := a.store.DeleteKeyword(claims.UserID, contactID, keyword); err != nil {
		errResp(w, http.StatusInternalServerError, "failed to delete keyword")
		return
	}
	dataResp(w, http.StatusOK, map[string]string{"message": "deleted"})
}
