package app

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/services"
)

// APIProviders is the UI boundary. No method returns a key or vault identifier.
type APIProviders struct {
	mu        sync.Mutex
	codexSrv  *http.Server
	providers *agent.Providers
	sessions  *services.Sessions
	catalog   *agent.PricingCatalog
}

func NewAPIProviders(providers *agent.Providers, sessions *services.Sessions) *APIProviders {
	return &APIProviders{providers: providers, sessions: sessions, catalog: agent.NewPricingCatalog()}
}
func (a *APIProviders) List() ([]agent.ProviderConfig, error) { return a.providers.List() }
func (a *APIProviders) Save(config agent.ProviderConfig, key string) (agent.ProviderConfig, error) {
	c, err := a.providers.Save(config, key)
	if err == nil {
		a.sessions.InvalidateCatalog(core.AgentLuna)
	}
	return c, err
}
func (a *APIProviders) Delete(id string) error {
	err := a.providers.Delete(id)
	if err == nil {
		a.sessions.InvalidateCatalog(core.AgentLuna)
	}
	return err
}

// Test performs a minimal request; the provider may charge for tokens.
func (a *APIProviders) Test(id string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	all, err := a.providers.List()
	if err != nil {
		return err
	}
	for _, c := range all {
		// Without a default model, listing the models proves the key for free.
		if c.ID == id && c.Model == "" {
			_, err = a.providers.Models(ctx, id)
			return err
		}
	}
	p, err := a.providers.Resolve(id)
	if err != nil {
		return err
	}
	_, err = p.Complete(ctx, []agent.Message{{Role: "user", Text: "Reply OK."}}, nil)
	return err
}

// Price looks up an estimated provider-specific model price.
func (a *APIProviders) Price(kind, model string) (agent.CatalogQuote, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	return a.catalog.Lookup(ctx, kind, model)
}

// StartCodexLogin starts a local PKCE callback server on 127.0.0.1:1455,
// saves the resulting OAuth token strictly in the OS vault as an openai-codex
// profile, and returns the browser authorization URL.
func (a *APIProviders) StartCodexLogin() (string, error) {
	pkce, err := agent.GeneratePKCE()
	if err != nil {
		return "", err
	}
	state, err := agent.RandomOAuthState()
	if err != nil {
		return "", err
	}
	a.mu.Lock()
	if a.codexSrv != nil {
		_ = a.codexSrv.Close()
		a.codexSrv = nil
	}
	a.mu.Unlock()

	ln, err := net.Listen("tcp", "127.0.0.1:1455")
	if err != nil {
		return "", errors.New("não foi possível abrir o callback local em localhost:1455")
	}

	mux := http.NewServeMux()
	srv := &http.Server{Handler: mux}
	a.mu.Lock()
	a.codexSrv = srv
	a.mu.Unlock()

	timeout := time.AfterFunc(10*time.Minute, func() {
		a.mu.Lock()
		if a.codexSrv == srv {
			a.codexSrv = nil
		}
		a.mu.Unlock()
		_ = srv.Close()
	})

	mux.HandleFunc("/auth/callback", func(w http.ResponseWriter, r *http.Request) {
		timeout.Stop()
		defer func() {
			go func() {
				time.Sleep(500 * time.Millisecond)
				a.mu.Lock()
				if a.codexSrv == srv {
					a.codexSrv = nil
				}
				a.mu.Unlock()
				_ = srv.Close()
			}()
		}()
		if r.URL.Query().Get("state") != state {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte("Estado inválido. Feche esta aba e tente novamente na Luna."))
			return
		}
		code := r.URL.Query().Get("code")
		if code == "" {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte("Código OAuth ausente. Feche esta aba e tente novamente na Luna."))
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		tok, err := agent.ExchangeCodexCode(ctx, "", code, pkce.Verifier, agent.CodexRedirectURI, nil)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			_, _ = w.Write([]byte("Falha ao concluir o login do Codex na Luna."))
			return
		}
		raw, err := json.Marshal(tok)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		id := ""
		if list, err := a.providers.List(); err == nil {
			for _, p := range list {
				if p.Kind == "openai-codex" {
					id = p.ID
					break
				}
			}
		}
		if _, err := a.providers.Save(agent.ProviderConfig{
			ID:           id,
			Name:         "OpenAI Codex",
			Kind:         "openai-codex",
			MaxSubagents: 4,
		}, string(raw)); err == nil {
			a.sessions.InvalidateCatalog(core.AgentLuna)
			if app := application.Get(); app != nil {
				app.Event.Emit("codex.login", CodexLogin{OK: true})
			}
		} else if app := application.Get(); app != nil {
			app.Event.Emit("codex.login", CodexLogin{OK: false, Error: err.Error()})
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<h3>Login concluído!</h3><p>Você já pode fechar esta aba e voltar para a Luna.</p>"))
	})

	go func() {
		_ = srv.Serve(ln)
	}()
	return agent.CodexAuthorizeURL("", state, pkce.Challenge, agent.CodexRedirectURI), nil
}

// ServiceShutdown closes any pending Codex OAuth callback listener on exit.
func (a *APIProviders) ServiceShutdown() error {
	a.mu.Lock()
	srv := a.codexSrv
	a.codexSrv = nil
	a.mu.Unlock()
	if srv != nil {
		return srv.Close()
	}
	return nil
}
