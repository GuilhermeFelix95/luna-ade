package app

import (
	"context"
	"time"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/services"
)

// APIProviders is the UI boundary. No method returns a key or vault identifier.
type APIProviders struct {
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
