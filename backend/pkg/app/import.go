package app

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"

	"contacts/pkg/auth"
	"contacts/pkg/store"
)

// maxImportBytes caps the uploaded export; a contact book is far smaller.
const maxImportBytes = 20 << 20

// importData merges a document produced by GET /export into the account.
func (a *App) importData(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	r.Body = http.MaxBytesReader(w, r.Body, maxImportBytes)

	var doc struct {
		Format  string                     `json:"format"`
		Version int                        `json:"version"`
		Data    map[string]json.RawMessage `json:"data"`
	}
	if err := decodeJSON(r, &doc); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			errResp(w, http.StatusRequestEntityTooLarge, "file is too large")
			return
		}
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if doc.Format != store.ExportFormat {
		errResp(w, http.StatusBadRequest, "not a contacts export file")
		return
	}
	if doc.Version < 1 || doc.Version > store.ExportVersion {
		errResp(w, http.StatusBadRequest, fmt.Sprintf("unsupported export version %d", doc.Version))
		return
	}

	res, err := a.store.ImportData(claims.UserID, doc.Data)
	if err != nil {
		if errors.Is(err, store.ErrInvalidImport) {
			errResp(w, http.StatusBadRequest, err.Error())
			return
		}
		log.Printf("importData error: user=%s err=%v", claims.UserID, err)
		errResp(w, http.StatusInternalServerError, "failed to import data")
		return
	}
	dataResp(w, http.StatusOK, res)
}
