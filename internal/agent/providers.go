package agent

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/zalando/go-keyring"
)

const providerSetting = "luna_agent_providers"
const vaultService = "luna-agent"

// SettingsStore persists non-secret preferences only.
type SettingsStore interface {
	Setting(string) (string, error)
	SetSetting(string, string) error
}

// Vault holds credentials outside Luna's database.
type Vault interface {
	Set(string, string) error
	Get(string) (string, error)
	Delete(string) error
}
type systemVault struct{}

func (systemVault) Set(id, key string) error      { return keyring.Set(vaultService, id, key) }
func (systemVault) Get(id string) (string, error) { return keyring.Get(vaultService, id) }
func (systemVault) Delete(id string) error        { return keyring.Delete(vaultService, id) }

// MCPServer is a user-configured tool server; credentials must not be stored in its fields.
type MCPServer struct {
	Name      string   `json:"name"`
	Transport string   `json:"transport"`
	URL       string   `json:"url"`
	Command   string   `json:"command"`
	Args      []string `json:"args"`
}

var serverName = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_-]{0,31}$`)

// ProviderConfig is safe to persist and return to the UI; it never contains a key.
type ProviderConfig struct {
	ID                 string      `json:"id"`
	Name               string      `json:"name"`
	Kind               string      `json:"kind"`
	BaseURL            string      `json:"baseURL"`
	Model              string      `json:"model"`
	MaxSubagents       int         `json:"maxSubagents"`
	CompactAt          int         `json:"compactAt"` // tokens; 0: the model's limit
	TokenLimit         int64       `json:"tokenLimit"`
	MoneyLimitMicros   int64       `json:"moneyLimitMicros"`
	PriceKnown         bool        `json:"priceKnown"`
	InputPriceMicros   int64       `json:"inputPriceMicros"`
	OutputPriceMicros  int64       `json:"outputPriceMicros"`
	PriceUpdated       string      `json:"priceUpdated"`
	DisableStreamUsage bool        `json:"disableStreamUsage"`
	MCPServers         []MCPServer `json:"mcpServers"`
	Credential         string      `json:"credential"`
	SecretID           string      `json:"-"`
}
type storedProvider struct {
	ProviderConfig
	SecretID string `json:"secretID,omitempty"`
}

// Providers manages profiles and secrets. It never writes a secret to SettingsStore.
type Providers struct {
	mu        sync.Mutex
	store     SettingsStore
	vault     Vault
	temporary map[string]string
	models    map[string]modelList
	quotas    map[string]quota
	limits    func(context.Context, string, string) (int, int) // for APIs that do not tell
}

type modelList struct {
	ids     []ModelInfo
	err     error
	expires time.Time
}

func NewProviders(store SettingsStore) *Providers {
	p := NewProvidersWithVault(store, systemVault{})
	p.limits = NewPricingCatalog().Limits
	return p
}
func NewProvidersWithVault(store SettingsStore, vault Vault) *Providers {
	return &Providers{store: store, vault: vault, temporary: map[string]string{}, models: map[string]modelList{}}
}
func (p *Providers) read() ([]storedProvider, error) {
	raw, err := p.store.Setting(providerSetting)
	if err != nil {
		return nil, err
	}
	if raw == "" {
		return []storedProvider{}, nil
	}
	var all []storedProvider
	if err := json.Unmarshal([]byte(raw), &all); err != nil {
		return nil, errors.New("agent: invalid provider configuration")
	}
	return all, nil
}
func (p *Providers) write(all []storedProvider) error {
	data, err := json.Marshal(all)
	if err != nil {
		return err
	}
	return p.store.SetSetting(providerSetting, string(data))
}
func randomID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}
func validateProvider(c ProviderConfig) error {
	if strings.TrimSpace(c.Name) == "" || len(c.Name) > 120 || len(c.Model) > 256 {
		return errors.New("agent: name required")
	}
	if c.TokenLimit < 0 || c.MoneyLimitMicros < 0 || c.InputPriceMicros < 0 || c.OutputPriceMicros < 0 || len(c.PriceUpdated) > 100 {
		return errors.New("agent: invalid limits or prices")
	}
	if c.CompactAt != 0 && (c.CompactAt < MinCompactAt || c.CompactAt > 100_000_000) {
		return errors.New("agent: o teto de contexto começa em 32000 tokens")
	}
	if len(c.MCPServers) > 8 {
		return errors.New("agent: too many MCP servers")
	}
	seen := map[string]bool{}
	for _, server := range c.MCPServers {
		if !serverName.MatchString(server.Name) || seen[server.Name] {
			return errors.New("agent: invalid or duplicate MCP server name")
		}
		seen[server.Name] = true
		switch server.Transport {
		case "http":
			if len(server.URL) > 2048 {
				return errors.New("agent: MCP URL too long")
			}
			if err := ValidateEndpoint(server.URL); err != nil {
				return err
			}
		case "stdio":
			if strings.TrimSpace(server.Command) == "" || len(server.Command) > 1024 || len(server.Args) > 32 {
				return errors.New("agent: invalid MCP command")
			}
			for _, arg := range server.Args {
				if len(arg) > 4096 || strings.ContainsRune(arg, 0) {
					return errors.New("agent: invalid MCP argument")
				}
			}
		default:
			return errors.New("agent: invalid MCP transport")
		}
	}
	if c.MaxSubagents < 0 || c.MaxSubagents > 16 {
		return errors.New("agent: invalid subagent limit")
	}
	switch c.Kind {
	case "openai", "openai-codex", "anthropic", "google", "compatible", "opencode-zen", "opencode-go", "claude-cli", "antigravity-cli":
	default:
		return errors.New("agent: unsupported provider")
	}
	if c.Kind == "compatible" && c.BaseURL == "" {
		return errors.New("agent: endpoint required")
	}
	if c.BaseURL != "" {
		if err := ValidateEndpoint(c.BaseURL); err != nil {
			return err
		}
	}
	return nil
}
func (p *Providers) List() ([]ProviderConfig, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	all, err := p.read()
	if err != nil {
		return nil, err
	}
	out := make([]ProviderConfig, 0, len(all))
	for _, v := range all {
		c := v.ProviderConfig
		c.SecretID = ""
		if v.SecretID == "" {
			c.Credential = "none"
		} else if _, ok := p.temporary[v.SecretID]; ok {
			c.Credential = "temporary"
		} else if v.Credential == "temporary" {
			c.Credential = "missing"
		} else {
			c.Credential = "stored"
		}
		out = append(out, c)
	}
	return out, nil
}

// Save stores a new key in the vault when possible. On failure it keeps the key
// only in process memory and reports credential=temporary. An empty key retains
// the existing credential, allowing profiles to be edited without revealing it.
func (p *Providers) Save(c ProviderConfig, key string) (ProviderConfig, error) {
	if err := validateProvider(c); err != nil {
		return ProviderConfig{}, err
	}
	if len(key) > 16384 {
		return ProviderConfig{}, errors.New("agent: key too long")
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	all, err := p.read()
	if err != nil {
		return ProviderConfig{}, err
	}
	i := -1
	var old storedProvider
	if c.ID != "" {
		for j, v := range all {
			if v.ID == c.ID {
				i = j
				old = v
				break
			}
		}
		if i < 0 {
			return ProviderConfig{}, errors.New("agent: provider not found")
		}
	} else {
		if c.ID, err = randomID(); err != nil {
			return ProviderConfig{}, err
		}
	}
	secretID := old.SecretID
	credential := old.Credential
	if key != "" {
		if old.SecretID != "" && old.Credential == "stored" {
			if p.vault == nil {
				return ProviderConfig{}, errors.New("não foi possível remover a chave antiga do cofre")
			}
			if err := p.vault.Delete(old.SecretID); err != nil && !errors.Is(err, keyring.ErrNotFound) {
				return ProviderConfig{}, errors.New("não foi possível remover a chave antiga do cofre")
			}
		}
		if secretID, err = randomID(); err != nil {
			return ProviderConfig{}, err
		}
		if p.vault != nil && p.vault.Set(secretID, key) == nil {
			credential = "stored"
		} else {
			p.temporary[secretID] = key
			credential = "temporary"
		}
	}
	c.Credential = credential
	c.SecretID = ""
	entry := storedProvider{ProviderConfig: c, SecretID: secretID}
	delete(p.models, c.ID)
	delete(p.quotas, c.ID)
	if i < 0 {
		all = append(all, entry)
	} else {
		all[i] = entry
	}
	if err = p.write(all); err != nil {
		if key != "" {
			delete(p.temporary, secretID)
			if credential == "stored" {
				_ = p.vault.Delete(secretID)
			}
		}
		return ProviderConfig{}, err
	}
	if key != "" && old.SecretID != "" {
		delete(p.temporary, old.SecretID)
	}
	if secretID == "" {
		c.Credential = "none"
	}
	return c, nil
}
func (p *Providers) Delete(id string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	all, err := p.read()
	if err != nil {
		return err
	}
	for i, v := range all {
		if v.ID == id {
			if v.Credential == "stored" && v.SecretID != "" {
				if p.vault == nil {
					return errors.New("não foi possível remover a chave do cofre")
				}
				if err = p.vault.Delete(v.SecretID); err != nil && !errors.Is(err, keyring.ErrNotFound) {
					return errors.New("não foi possível remover a chave do cofre")
				}
			}
			all = append(all[:i], all[i+1:]...)
			if err = p.write(all); err != nil {
				return errors.New("a chave foi removida, mas não foi possível remover o provedor")
			}
			delete(p.temporary, v.SecretID)
			delete(p.models, id)
			delete(p.quotas, id)
			return nil
		}
	}
	return errors.New("agent: provider not found")
}

// Resolve is for the engine only. Never expose its return value to the frontend.
func (p *Providers) Resolve(id string) (Provider, error) {
	provider, _, err := p.ResolveProfile(id)
	return provider, err
}

// secret returns the profile's key. The caller holds p.mu.
func (p *Providers) secret(v storedProvider) (string, error) {
	key := p.temporary[v.SecretID]
	if key == "" && v.SecretID != "" && v.Credential == "stored" && p.vault != nil {
		var err error
		if key, err = p.vault.Get(v.SecretID); err != nil {
			return "", errors.New("agent: API key unavailable")
		}
	}
	if key == "" && (v.Kind != "compatible" && v.Kind != "claude-cli" && v.Kind != "antigravity-cli" || v.SecretID != "") {
		return "", errors.New("agent: API key required")
	}
	return key, nil
}

// find returns the stored profile and its key.
func (p *Providers) find(id string) (storedProvider, string, error) {
	all, err := p.read()
	if err != nil {
		return storedProvider{}, "", err
	}
	for _, v := range all {
		if v.ID == id {
			key, err := p.secret(v)
			return v, key, err
		}
	}
	return storedProvider{}, "", errors.New("agent: provider not found")
}

// Models lists the models of a profile's API that can call tools. The answer is
// kept for a while, failures for less.
func (p *Providers) Models(ctx context.Context, id string) ([]ModelInfo, error) {
	p.mu.Lock()
	cached, known := p.models[id]
	if known && time.Now().Before(cached.expires) {
		p.mu.Unlock()
		return cached.ids, cached.err
	}
	v, key, err := p.find(id)
	p.mu.Unlock()
	if err != nil {
		return nil, err
	}
	// `agy models` takes seconds and runs before a turn: answer with the old
	// list and refresh it behind.
	if known && cached.err == nil && v.Kind == "antigravity-cli" {
		p.mu.Lock()
		cached.expires = time.Now().Add(time.Minute) // one refresh at a time
		p.models[id] = cached
		p.mu.Unlock()
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			if ids, err := ListAntigravityModels(ctx, ""); err == nil {
				p.mu.Lock()
				p.models[id] = modelList{ids, nil, time.Now().Add(10 * time.Minute)}
				p.mu.Unlock()
			}
		}()
		return cached.ids, nil
	}
	var ids []ModelInfo
	switch v.Kind {
	case "claude-cli":
		ids = ClaudeCLIModels(v.Model)
	case "antigravity-cli":
		ids, err = ListAntigravityModels(ctx, "")
		if err != nil {
			ids = []ModelInfo{{ID: "default", Efforts: AntigravityCLIEfforts}}
		}
	case "openai-codex":
		var tok OAuthToken
		if json.Unmarshal([]byte(key), &tok) != nil {
			tok = OAuthToken{AccessToken: key}
		}
		if tok.Expired(time.Now()) && tok.RefreshToken != "" {
			if renewed, rerr := RefreshCodexToken(ctx, "", tok.RefreshToken, nil); rerr == nil {
				tok = renewed
				if raw, merr := json.Marshal(renewed); merr == nil {
					p.mu.Lock()
					if v.Credential == "stored" && p.vault != nil && v.SecretID != "" {
						_ = p.vault.Set(v.SecretID, string(raw))
					} else if v.SecretID != "" {
						p.temporary[v.SecretID] = string(raw)
					}
					p.mu.Unlock()
				}
			}
		}
		var client *http.Client
		if tok.AccountID != "" {
			acct := tok.AccountID
			client = &http.Client{
				Timeout:       10 * time.Second,
				CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
				Transport:     &headerTransport{base: http.DefaultTransport, headers: map[string]string{"chatgpt-account-id": acct}},
			}
		}
		base := v.BaseURL
		if base == "" {
			base = CodexBaseURL
		}
		ids, err = listModels(ctx, "openai", base, tok.AccessToken, client, false)
	default:
		ids, err = listModels(ctx, v.Kind, v.BaseURL, key, nil, false)
	}
	for i := range ids {
		if ids[i].ContextWindow == 0 && p.limits != nil {
			window, output := p.limits(ctx, v.Kind, ids[i].ID)
			ids[i].ContextWindow, ids[i].MaxOutput = window, max(ids[i].MaxOutput, output)
		}
	}
	ttl := 10 * time.Minute
	if err != nil {
		ttl = 30 * time.Second
	}
	p.mu.Lock()
	p.models[id] = modelList{ids, err, time.Now().Add(ttl)}
	p.mu.Unlock()
	return ids, err
}

// ResolveProfile obtains a consistent snapshot of the profile and credential.
// ref is a profile ID, or "ID:model" to use another model of the same API; the
// registered price then does not apply.
func (p *Providers) ResolveProfile(ref string) (Provider, ProviderConfig, error) {
	id, model, _ := strings.Cut(ref, ":")
	p.mu.Lock()
	defer p.mu.Unlock()
	v, key, err := p.find(id)
	if err != nil {
		return nil, ProviderConfig{}, err
	}
	if model != "" && model != v.Model {
		v.Model, v.PriceKnown, v.InputPriceMicros, v.OutputPriceMicros = model, false, 0, 0
	}
	if v.Model == "" && v.Kind != "claude-cli" && v.Kind != "antigravity-cli" {
		return nil, ProviderConfig{}, errors.New("agent: escolha um modelo")
	}
	switch v.Kind {
	case "openai":
		base := v.BaseURL
		if base == "" {
			base = "https://api.openai.com/v1"
		}
		return &OpenAIProvider{BaseURL: base, Model: v.Model, Key: key, StreamUsage: true}, v.ProviderConfig, nil
	case "openai-codex":
		var tok OAuthToken
		if err := json.Unmarshal([]byte(key), &tok); err != nil {
			tok = OAuthToken{AccessToken: key}
		}
		base := v.BaseURL
		if base == "" {
			base = CodexBaseURL
		}
		secretID := v.SecretID
		cred := v.Credential
		return &CodexProvider{
			BaseURL: base,
			Model:   v.Model,
			Token:   tok,
			Save: func(renewed OAuthToken) error {
				raw, err := json.Marshal(renewed)
				if err != nil {
					return err
				}
				p.mu.Lock()
				defer p.mu.Unlock()
				if cred == "stored" && p.vault != nil && secretID != "" {
					return p.vault.Set(secretID, string(raw))
				}
				p.temporary[secretID] = string(raw)
				return nil
			},
		}, v.ProviderConfig, nil
	case "claude-cli":
		return &ClaudeCLIProvider{Model: v.Model}, v.ProviderConfig, nil
	case "antigravity-cli":
		return &AntigravityCLIProvider{Model: v.Model}, v.ProviderConfig, nil
	case "compatible":
		return &OpenAIProvider{BaseURL: v.BaseURL, Model: v.Model, Key: key, StreamUsage: !v.DisableStreamUsage}, v.ProviderConfig, nil
	case "anthropic":
		return &AnthropicProvider{BaseURL: v.BaseURL, Model: v.Model, Key: key}, v.ProviderConfig, nil
	case "google":
		return &GeminiProvider{BaseURL: v.BaseURL, Model: v.Model, Key: key}, v.ProviderConfig, nil
	case "opencode-zen":
		base := v.BaseURL
		if base == "" {
			base = OpenCodeZenBaseURL
		}
		return &OpenCodeProvider{BaseURL: base, Model: v.Model, Key: key}, v.ProviderConfig, nil
	case "opencode-go":
		base := v.BaseURL
		if base == "" {
			base = OpenCodeGoBaseURL
		}
		return &OpenCodeProvider{BaseURL: base, Model: v.Model, Key: key}, v.ProviderConfig, nil
	}
	return nil, ProviderConfig{}, errors.New("agent: unsupported provider")
}

type headerTransport struct {
	base    http.RoundTripper
	headers map[string]string
}

func (t *headerTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	clone := req.Clone(req.Context())
	for k, v := range t.headers {
		clone.Header.Set(k, v)
	}
	return t.base.RoundTrip(clone)
}
