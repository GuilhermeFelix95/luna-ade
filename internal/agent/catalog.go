package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"
)

// CatalogQuote is a provider-specific, estimated price in USD per million tokens.
type CatalogQuote struct {
	InputMicros  int64  `json:"inputMicros"`
	OutputMicros int64  `json:"outputMicros"`
	Updated      string `json:"updated"`
	Fetched      string `json:"fetched"`
	Source       string `json:"source"`
}
type catalogModel struct {
	Cost    map[string]any `json:"cost"`
	Updated string         `json:"last_updated"`
	Limit   struct {
		Context int `json:"context"`
		Output  int `json:"output"`
	} `json:"limit"`
}
type catalogProvider struct {
	Models map[string]catalogModel `json:"models"`
}
type PricingCatalog struct {
	mu       sync.Mutex
	url      string
	client   *http.Client
	models   map[string]catalogProvider
	fetched  time.Time
	failedAt time.Time
}

func NewPricingCatalog() *PricingCatalog {
	return &PricingCatalog{url: "https://models.dev/api.json", client: &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
func (c *PricingCatalog) Lookup(ctx context.Context, kind, model string) (CatalogQuote, error) {
	if kind != "openai" && kind != "anthropic" && kind != "google" {
		return CatalogQuote{}, errors.New("o preço deste provedor deve ser informado manualmente")
	}
	if strings.TrimSpace(model) == "" {
		return CatalogQuote{}, errors.New("informe o modelo")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.load(ctx); err != nil {
		return CatalogQuote{}, err
	}
	v, ok := c.models[kind].Models[model]
	if !ok {
		return CatalogQuote{}, errors.New("modelo não encontrado no catálogo")
	}
	input, okIn := catalogPrice(v.Cost, "input")
	output, okOut := catalogPrice(v.Cost, "output")
	if !okIn || !okOut {
		return CatalogQuote{}, errors.New("catálogo não informa preço completo para este modelo")
	}
	if write, ok := catalogPrice(v.Cost, "cache_write"); ok && write > input {
		input = write
	}
	return CatalogQuote{InputMicros: input, OutputMicros: output, Updated: v.Updated, Fetched: c.fetched.Format(time.RFC3339), Source: "models.dev"}, nil
}

// load fetches the catalog once a day, with a 60s negative backoff on failure.
// The caller holds c.mu; c.mu is released during the HTTP call.
func (c *PricingCatalog) load(ctx context.Context) error {
	if c.models != nil && time.Since(c.fetched) <= 24*time.Hour {
		return nil
	}
	if !c.failedAt.IsZero() && time.Since(c.failedAt) < time.Minute {
		return errors.New("catálogo indisponível")
	}
	url, client := c.url, c.client
	c.mu.Unlock()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	var all map[string]catalogProvider
	var loadErr error
	if err != nil {
		loadErr = errors.New("catálogo indisponível")
	} else {
		req.Header.Set("User-Agent", "Luna-ADE/1.0")
		res, doErr := client.Do(req)
		if doErr != nil {
			loadErr = errors.New("não foi possível consultar o catálogo")
		} else {
			defer res.Body.Close()
			if res.StatusCode != http.StatusOK {
				loadErr = errors.New("catálogo indisponível")
			} else {
				data, readErr := io.ReadAll(io.LimitReader(res.Body, 16<<20+1))
				if readErr != nil || len(data) > 16<<20 {
					loadErr = errors.New("resposta inválida do catálogo")
				} else if json.Unmarshal(data, &all) != nil {
					loadErr = errors.New("resposta inválida do catálogo")
				}
			}
		}
	}
	c.mu.Lock()
	if loadErr != nil {
		c.failedAt = time.Now().UTC()
		return loadErr
	}
	c.models = all
	c.fetched = time.Now().UTC()
	c.failedAt = time.Time{}
	return nil
}

// Limits is the context window and largest answer of an official model, zeros
// when the catalog does not know it.
func (c *PricingCatalog) Limits(ctx context.Context, kind, model string) (window, output int) {
	if kind != "openai" && kind != "anthropic" && kind != "google" {
		return 0, 0 // another host may serve the same name with other limits
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.load(ctx) != nil {
		return 0, 0
	}
	limit := c.models[kind].Models[model].Limit
	return limit.Context, limit.Output
}

// Use the highest available text price in the catalog, including longer-context
// tiers. Prices are estimates and never claim to match a specific contract.
func catalogPrice(cost map[string]any, name string) (int64, bool) {
	var maxValue float64
	found := false
	var visit func(map[string]any)
	visit = func(values map[string]any) {
		for k, v := range values {
			if nested, ok := v.(map[string]any); ok {
				visit(nested)
				continue
			}
			if k != name && !strings.HasPrefix(k, name+"_") {
				continue
			}
			if strings.Contains(k, "audio") || strings.Contains(k, "video") || strings.Contains(k, "image") {
				continue
			}
			number, ok := v.(float64)
			if !ok || math.IsNaN(number) || math.IsInf(number, 0) || number < 0 || number > float64(math.MaxInt64)/1000000 {
				continue
			}
			if !found || number > maxValue {
				maxValue = number
			}
			found = true
		}
	}
	visit(cost)
	if !found {
		return 0, false
	}
	return int64(math.Ceil(maxValue * 1000000)), true
}
