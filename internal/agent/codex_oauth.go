package agent

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	// CodexBaseURL is the ChatGPT Codex backend endpoint.
	CodexBaseURL = "https://chatgpt.com/backend-api/codex"
	// CodexAuthBaseURL is the OAuth authorization server for Codex.
	CodexAuthBaseURL = "https://auth.openai.com"
	// CodexClientID is the public OAuth client ID used for personal Codex login.
	CodexClientID = "app_EMoamEEZ73f0CkXaXp7hrann"
	// CodexRedirectURI is the local loopback callback URI for PKCE login.
	CodexRedirectURI = "http://localhost:1455/auth/callback"
	// CodexScope lists the OAuth scopes requested for Codex access.
	CodexScope = "openid profile email offline_access"

	codexJWTClaimPath = "https://api.openai.com/auth"
)

// OAuthToken holds credentials stored strictly in the OS vault.
type OAuthToken struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresAt    int64  `json:"expires_at"` // Unix seconds
	AccountID    string `json:"account_id,omitempty"`
}

// Expired reports whether the token is expired or within 60 s of expiring.
func (t OAuthToken) Expired(now time.Time) bool {
	return t.ExpiresAt > 0 && now.Unix() >= t.ExpiresAt-60
}

// PKCEPair holds a code verifier and its S256 challenge.
type PKCEPair struct {
	Verifier  string
	Challenge string
}

// GeneratePKCE creates a cryptographically random PKCE verifier/challenge pair.
func GeneratePKCE() (PKCEPair, error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return PKCEPair{}, err
	}
	verifier := base64.RawURLEncoding.EncodeToString(raw[:])
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])
	return PKCEPair{Verifier: verifier, Challenge: challenge}, nil
}

// CodexAuthorizeURL builds the browser login URL for OpenAI Codex PKCE flow.
func CodexAuthorizeURL(authBase, state, challenge, redirectURI string) string {
	if authBase == "" {
		authBase = CodexAuthBaseURL
	}
	if redirectURI == "" {
		redirectURI = CodexRedirectURI
	}
	q := url.Values{
		"response_type":             {"code"},
		"client_id":                 {CodexClientID},
		"redirect_uri":              {redirectURI},
		"scope":                     {CodexScope},
		"code_challenge":            {challenge},
		"code_challenge_method":     {"S256"},
		"state":                     {state},
		"codex_cli_simplified_flow": {"true"},
	}
	return strings.TrimRight(authBase, "/") + "/oauth/authorize?" + q.Encode()
}

// RandomOAuthState generates a random CSRF state string.
func RandomOAuthState() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}

// ExtractCodexAccountID reads chatgpt_account_id from an OAuth JWT payload without
// verifying the signature (used only to attach the account routing header).
func ExtractCodexAccountID(jwt string) string {
	parts := strings.Split(jwt, ".")
	if len(parts) < 2 {
		return ""
	}
	decoded, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return ""
	}
	var payload map[string]json.RawMessage
	if err := json.Unmarshal(decoded, &payload); err != nil {
		return ""
	}
	raw, ok := payload[codexJWTClaimPath]
	if !ok {
		return ""
	}
	var claim struct {
		AccountID string `json:"chatgpt_account_id"`
	}
	if err := json.Unmarshal(raw, &claim); err != nil {
		return ""
	}
	return claim.AccountID
}

// DeviceCode represents the response from starting a Codex device-code login.
type DeviceCode struct {
	DeviceAuthID    string `json:"device_auth_id"`
	UserCode        string `json:"user_code"`
	IntervalSeconds int    `json:"interval"`
	VerificationURI string `json:"verification_uri"`
}

func oauthClient(client *http.Client) *http.Client {
	if client != nil {
		return client
	}
	return &http.Client{Timeout: 15 * time.Second}
}

func parseOAuthTokenResponse(body io.Reader) (OAuthToken, error) {
	var res struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
	}
	if err := json.NewDecoder(io.LimitReader(body, 64<<10)).Decode(&res); err != nil {
		return OAuthToken{}, errors.New("agent: resposta OAuth inválida")
	}
	if res.AccessToken == "" {
		return OAuthToken{}, errors.New("agent: resposta OAuth sem token de acesso")
	}
	exp := int64(0)
	if res.ExpiresIn > 0 {
		exp = time.Now().Unix() + res.ExpiresIn
	}
	return OAuthToken{
		AccessToken:  res.AccessToken,
		RefreshToken: res.RefreshToken,
		ExpiresAt:    exp,
		AccountID:    ExtractCodexAccountID(res.AccessToken),
	}, nil
}

// ExchangeCodexCode trades an authorization code + PKCE verifier for OAuth tokens.
func ExchangeCodexCode(ctx context.Context, authBase, code, verifier, redirectURI string, client *http.Client) (OAuthToken, error) {
	if authBase == "" {
		authBase = CodexAuthBaseURL
	}
	if redirectURI == "" {
		redirectURI = CodexRedirectURI
	}
	form := url.Values{
		"grant_type":    {"authorization_code"},
		"client_id":     {CodexClientID},
		"code":          {code},
		"code_verifier": {verifier},
		"redirect_uri":  {redirectURI},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(authBase, "/")+"/oauth/token", strings.NewReader(form.Encode()))
	if err != nil {
		return OAuthToken{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := oauthClient(client).Do(req)
	if err != nil {
		return OAuthToken{}, errors.New("agent: falha ao trocar código OAuth")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return OAuthToken{}, fmt.Errorf("agent: OAuth retornou HTTP %d", res.StatusCode)
	}
	return parseOAuthTokenResponse(res.Body)
}

// RefreshCodexToken renews an expired Codex OAuth token using its refresh token.
func RefreshCodexToken(ctx context.Context, authBase, refreshToken string, client *http.Client) (OAuthToken, error) {
	if authBase == "" {
		authBase = CodexAuthBaseURL
	}
	if refreshToken == "" {
		return OAuthToken{}, errors.New("agent: refresh token ausente")
	}
	form := url.Values{
		"grant_type":    {"refresh_token"},
		"client_id":     {CodexClientID},
		"refresh_token": {refreshToken},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(authBase, "/")+"/oauth/token", strings.NewReader(form.Encode()))
	if err != nil {
		return OAuthToken{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := oauthClient(client).Do(req)
	if err != nil {
		return OAuthToken{}, errors.New("agent: falha ao renovar token OAuth")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return OAuthToken{}, fmt.Errorf("agent: renovação OAuth retornou HTTP %d", res.StatusCode)
	}
	tok, err := parseOAuthTokenResponse(res.Body)
	if err != nil {
		return OAuthToken{}, err
	}
	if tok.RefreshToken == "" {
		tok.RefreshToken = refreshToken
	}
	return tok, nil
}

// RequestCodexDeviceCode starts the device-code fallback login flow.
func RequestCodexDeviceCode(ctx context.Context, authBase string, client *http.Client) (DeviceCode, error) {
	if authBase == "" {
		authBase = CodexAuthBaseURL
	}
	payload, _ := json.Marshal(map[string]string{"client_id": CodexClientID})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(authBase, "/")+"/api/accounts/deviceauth/usercode", strings.NewReader(string(payload)))
	if err != nil {
		return DeviceCode{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := oauthClient(client).Do(req)
	if err != nil {
		return DeviceCode{}, errors.New("agent: falha ao iniciar login por código")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return DeviceCode{}, fmt.Errorf("agent: login por código retornou HTTP %d", res.StatusCode)
	}
	var dc DeviceCode
	if err := json.NewDecoder(io.LimitReader(res.Body, 16<<10)).Decode(&dc); err != nil {
		return DeviceCode{}, errors.New("agent: resposta de código inválida")
	}
	if dc.IntervalSeconds <= 0 {
		dc.IntervalSeconds = 5
	}
	dc.VerificationURI = strings.TrimRight(authBase, "/") + "/codex/device"
	return dc, nil
}

// CodexProvider wraps OpenAIResponsesProvider with automatic OAuth token refresh.
type CodexProvider struct {
	mu      sync.Mutex
	BaseURL string
	AuthURL string
	Model   string
	Token   OAuthToken
	Client  *http.Client
	Save    func(OAuthToken) error
	Effort  string
	MaxOut  int
	Window  int
}

// Tune sets reasoning effort, max output tokens, and model context window.
func (p *CodexProvider) Tune(effort string, maxOutput, window int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.Effort = effort
	if maxOutput > 0 {
		p.MaxOut = min(maxOutput, maxOutputTokens)
	}
	p.Window = window
}

func (p *CodexProvider) inner(ctx context.Context) (*OpenAIResponsesProvider, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.Token.AccessToken == "" {
		return nil, errors.New("agent: login do Codex necessário")
	}
	if p.Token.Expired(time.Now()) {
		renewed, err := RefreshCodexToken(ctx, p.AuthURL, p.Token.RefreshToken, p.Client)
		if err != nil {
			return nil, err
		}
		p.Token = renewed
		if p.Save != nil {
			_ = p.Save(renewed)
		}
	}
	base := p.BaseURL
	if base == "" {
		base = CodexBaseURL
	}
	headers := map[string]string{}
	if p.Token.AccountID != "" {
		headers["chatgpt-account-id"] = p.Token.AccountID
	}
	return &OpenAIResponsesProvider{
		BaseURL:   base,
		Model:     p.Model,
		Key:       p.Token.AccessToken,
		Client:    p.Client,
		Effort:    p.Effort,
		MaxTokens: p.MaxOut,
		Window:    p.Window,
		Headers:   headers,
	}, nil
}

// Complete sends a request to the Codex backend via the Responses API.
func (p *CodexProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	in, err := p.inner(ctx)
	if err != nil {
		return Message{}, err
	}
	return in.Complete(ctx, messages, tools)
}

// Stream sends a streaming SSE request to the Codex backend via the Responses API.
func (p *CodexProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	in, err := p.inner(ctx)
	if err != nil {
		return Message{}, err
	}
	return in.Stream(ctx, messages, tools, onText)
}
