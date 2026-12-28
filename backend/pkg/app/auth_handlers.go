package app

import (
	"contacts/pkg/auth"
	"contacts/pkg/model"
	"contacts/pkg/store"
	"errors"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
	"log"
	"net/http"
)

// --- auth handlers ---

func (a *App) register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if msg := validateRegister(&req); msg != "" {
		errResp(w, http.StatusBadRequest, msg)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	user, err := a.store.Register(req.Email, req.Name, string(hash))
	if errors.Is(err, store.ErrEmailTaken) {
		errResp(w, http.StatusConflict, "email already in use")
		return
	}
	if err != nil {
		log.Printf("register error: %v", err)
		errResp(w, http.StatusInternalServerError, "failed to register")
		return
	}

	// With confirmation enforced the account gets no session until the link in
	// the email is opened; the client then shows a "check your email" screen.
	if a.verificationRequired() {
		a.sendVerification(user.UserID, user.Email, user.Name)
		dataResp(w, http.StatusCreated, model.AuthResponse{User: user, VerificationRequired: true})
		return
	}

	token, err := a.auth.Generate(user.UserID, user.Email, user.Role)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to generate token")
		return
	}

	refreshToken, err := a.store.IssueRefreshToken(user.UserID, a.refreshTTL)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to issue refresh token")
		return
	}

	dataResp(w, http.StatusCreated, model.AuthResponse{Token: token, User: user, RefreshToken: refreshToken})
}

func (a *App) login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &req); err != nil {
		errResp(w, http.StatusBadRequest, "invalid request body")
		return
	}
	email := normalizeEmail(req.Email)

	// Per-account cap: the per-IP limit alone does not stop a password-guessing
	// run spread over many addresses.
	if !a.allow("login:"+email, loginAttemptsPerWindow, loginAttemptsWindow) {
		tooManyRequests(w, loginAttemptsWindow)
		return
	}

	user, hash, err := a.store.GetUserByEmailWithHash(email)
	if errors.Is(err, pgx.ErrNoRows) {
		// Spend the same bcrypt time as a real check, so response time does not
		// reveal whether the email is registered.
		bcrypt.CompareHashAndPassword(dummyPasswordHash, []byte(req.Password))
		errResp(w, http.StatusUnauthorized, "invalid credentials")
		return
	}
	if err != nil {
		log.Printf("login error: %v", err)
		errResp(w, http.StatusInternalServerError, "failed to log in")
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)); err != nil {
		errResp(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	// Checked only after the password, so it does not reveal which emails exist.
	if a.verificationRequired() {
		verified, err := a.store.IsEmailVerified(user.UserID)
		if err != nil {
			log.Printf("login verification check error: %v", err)
			errResp(w, http.StatusInternalServerError, "failed to log in")
			return
		}
		if !verified {
			errResp(w, http.StatusForbidden, "email not verified")
			return
		}
	}

	token, err := a.auth.Generate(user.UserID, user.Email, user.Role)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to generate token")
		return
	}

	refreshToken, err := a.store.IssueRefreshToken(user.UserID, a.refreshTTL)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to issue refresh token")
		return
	}

	dataResp(w, http.StatusOK, model.AuthResponse{Token: token, User: user, RefreshToken: refreshToken})
}

func (a *App) me(w http.ResponseWriter, r *http.Request) {
	claims := auth.GetUser(r)
	user, err := a.store.GetUserByID(claims.UserID)
	if err != nil {
		errResp(w, http.StatusNotFound, "user not found")
		return
	}
	verified, err := a.store.IsEmailVerified(claims.UserID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to load user")
		return
	}
	sub, err := a.store.GoogleSubByID(claims.UserID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to load user")
		return
	}
	hash, err := a.store.GetPasswordHashByID(claims.UserID)
	if err != nil {
		errResp(w, http.StatusInternalServerError, "failed to load user")
		return
	}
	dataResp(w, http.StatusOK, struct {
		model.User
		EmailVerified bool `json:"email_verified"`
		GoogleLinked  bool `json:"google_linked"`
		HasPassword   bool `json:"has_password"`
	}{user, verified, sub != "", hash != ""})
}
