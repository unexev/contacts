package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/config"
	"contacts/pkg/googleid"
	"contacts/pkg/mailer"
	"contacts/pkg/storage"
	"contacts/pkg/store"
	"database/sql"
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type App struct {
	store *store.Store
	auth  *auth.Manager

	photos storage.Store // nil when photo storage is not configured

	limiter rateLimiter // nil disables rate limiting

	userState func(userID string) (exists, verified bool, err error) // nil uses the store

	google googleid.Verifier // nil when Google sign-in is not configured

	mailer mailer.Sender // nil when email is not configured
	apiURL string        // public URL of this backend, for links in emails
	appURL string        // public URL of the web app, for redirects

	refreshTTL   time.Duration
	refreshGrace time.Duration
}

type Option func(*App)

func WithRefreshTokens(ttl, grace time.Duration) Option {
	return func(a *App) {
		a.refreshTTL = ttl
		a.refreshGrace = grace
	}
}

// WithGoogleVerifier replaces the Google ID token verifier (tests).
func WithGoogleVerifier(v googleid.Verifier) Option {
	return func(a *App) { a.google = v }
}

func New(s *store.Store, a *auth.Manager, opts ...Option) *App {
	cfg, _ := config.Load(false)
	app := &App{
		store:        s,
		auth:         a,
		limiter:      storeLimiter{store: s},
		refreshTTL:   time.Duration(cfg.RefreshTTLDays) * 24 * time.Hour,
		refreshGrace: time.Duration(cfg.RefreshGraceSeconds) * time.Second,
	}
	if m := mailer.New(cfg.ResendAPIKey, cfg.EmailFrom); m != nil {
		app.mailer = m
		app.apiURL = cfg.APIURL
		app.appURL = cfg.AppURL
	}
	if v := googleid.New(cfg.GoogleClientIDs); v != nil {
		app.google = v
	}
	if sc := storage.New(cfg.SupabaseURL, cfg.SupabaseServiceKey, cfg.SupabaseBucket); sc.Configured() {
		app.photos = sc
	}
	for _, o := range opts {
		o(app)
	}
	return app
}

func (a *App) Handler() http.Handler {
	r := chi.NewRouter()

	r.Use(securityHeaders)
	r.Use(CORS())
	r.Use(a.rateLimit(30))

	r.Route("/api", func(r chi.Router) {
		r.Post("/auth/register", a.register)
		r.Post("/auth/login", a.login)
		r.Post("/auth/google", a.googleLogin)
		r.Post("/auth/refresh", a.refresh)
		r.Post("/auth/logout", a.logout)
		r.Get("/auth/verify-email", a.verifyEmail)
		r.Post("/auth/resend-verification", a.resendVerification)
		r.Group(func(r chi.Router) {
			r.Use(a.auth.Middleware)
			r.Use(a.requireUser)
			r.Get("/auth/me", a.me)
			r.Delete("/auth/me", a.deleteAccount)
			r.Put("/auth/me", a.updateCredentials)

			r.Group(func(r chi.Router) {
				r.Use(a.requireVerified)

				r.Get("/contacts", a.listContacts)
				r.Post("/contacts", a.createContact)
				r.Get("/contacts/{id}", a.getContact)
				r.Put("/contacts/{id}", a.updateContact)
				r.Delete("/contacts/{id}", a.deleteContact)

				r.Put("/contacts/{id}/photo", a.putPhoto)
				r.Delete("/contacts/{id}/photo", a.deletePhoto)

				r.Get("/contacts/{id}/locations", a.listLocations)
				r.Post("/contacts/{id}/locations", a.createLocation)
				r.Put("/contacts/{id}/locations/{locationId}", a.updateLocation)
				r.Delete("/contacts/{id}/locations/{locationId}", a.deleteLocation)
				r.Get("/contacts/{id}/partnerships", a.listPartnerships)
				r.Post("/contacts/{id}/partnerships", a.createPartnership)
				r.Put("/contacts/{id}/partnerships/{partnershipId}", a.updatePartnership)
				r.Delete("/contacts/{id}/partnerships/{partnershipId}", a.deletePartnership)

				r.Get("/contacts/{id}/nationalities", a.listNationalities)
				r.Post("/contacts/{id}/nationalities", a.createNationality)
				r.Put("/contacts/{id}/nationalities/{nationalityId}", a.updateNationality)
				r.Delete("/contacts/{id}/nationalities/{nationalityId}", a.deleteNationality)

				r.Get("/contacts/{id}/phones", a.listPhones)
				r.Post("/contacts/{id}/phones", a.createPhone)
				r.Put("/contacts/{id}/phones/{phoneId}", a.updatePhone)
				r.Delete("/contacts/{id}/phones/{phoneId}", a.deletePhone)

				r.Get("/contacts/{id}/emails", a.listEmails)
				r.Post("/contacts/{id}/emails", a.createEmail)
				r.Put("/contacts/{id}/emails/{emailId}", a.updateEmail)
				r.Delete("/contacts/{id}/emails/{emailId}", a.deleteEmail)

				r.Get("/contacts/{id}/urls", a.listURLs)
				r.Post("/contacts/{id}/urls", a.createURL)
				r.Put("/contacts/{id}/urls/{urlId}", a.updateURL)
				r.Delete("/contacts/{id}/urls/{urlId}", a.deleteURL)

				r.Get("/contacts/{id}/notes", a.listNotes)
				r.Post("/contacts/{id}/notes", a.createNote)
				r.Put("/contacts/{id}/notes/{noteId}", a.updateNote)
				r.Delete("/contacts/{id}/notes/{noteId}", a.deleteNote)

				r.Get("/contacts/{id}/keywords", a.listKeywords)
				r.Post("/contacts/{id}/keywords", a.createKeyword)
				r.Delete("/contacts/{id}/keywords/{keyword}", a.deleteKeyword)

				r.Get("/contacts/{id}/cards", a.listCards)
				r.Post("/contacts/{id}/cards", a.createCard)
				r.Put("/contacts/{id}/cards/{cardId}", a.updateCard)
				r.Delete("/contacts/{id}/cards/{cardId}", a.deleteCard)

				r.Get("/contacts/{id}/bank-accounts", a.listBankAccounts)
				r.Post("/contacts/{id}/bank-accounts", a.createBankAccount)
				r.Put("/contacts/{id}/bank-accounts/{bankAccountId}", a.updateBankAccount)
				r.Delete("/contacts/{id}/bank-accounts/{bankAccountId}", a.deleteBankAccount)

				r.Get("/contacts/{id}/relationships", a.listRelationships)
				r.Post("/contacts/{id}/relationships", a.createRelationship)
				r.Delete("/contacts/{id}/relationships/{relatedContactId}", a.deleteRelationship)

				r.Get("/contacts/{id}/organizations", a.listContactOrganizations)
				r.Post("/contacts/{id}/organizations", a.createContactOrganization)
				r.Put("/contacts/{id}/organizations/{organizationId}", a.updateContactOrganization)
				r.Delete("/contacts/{id}/organizations/{organizationId}", a.deleteContactOrganization)

				r.Get("/marital-statuses", a.listMaritalStatuses)
				r.Get("/relationship-types", a.listRelationshipTypes)
				r.Get("/organizations/achievements", a.listOrganizationAchievements)
				r.Get("/organizations", a.listOrganizations)
				r.Post("/organizations", a.createOrganization)

				r.Get("/birthdays", a.getBirthdays)
				r.Get("/anniversaries", a.getAnniversaries)

				// Sync
				r.Get("/sync", a.syncPull)
				r.Post("/sync/push", a.syncPush)

				r.Get("/export", a.exportData)
				r.Post("/import", a.importData)
			})
		})
	})

	return r
}

// --- helpers ---

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func dataResp(w http.ResponseWriter, status int, v any) {
	writeJSON(w, status, map[string]any{"data": v})
}

func paginatedResp(w http.ResponseWriter, status int, data any, total, limit, offset int) {
	writeJSON(w, status, map[string]any{
		"data":   data,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

func errResp(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, v any) error {
	return json.NewDecoder(r.Body).Decode(v)
}

func parsePagination(r *http.Request) (limit, offset int) {
	limit = 50
	offset = 0
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			limit = n
		}
	}
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			offset = n
		}
	}
	return
}

func nullString(s string) sql.NullString {
	s = strings.TrimSpace(s)
	return sql.NullString{String: s, Valid: s != ""}
}

func boolOrDefault(v *bool, def bool) bool {
	if v != nil {
		return *v
	}
	return def
}
