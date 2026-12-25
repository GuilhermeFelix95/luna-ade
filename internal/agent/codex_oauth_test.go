package agent

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestCodexPKCEAndAccountID(t *testing.T) {
	pkce, err := GeneratePKCE()
	if err != nil || pkce.Verifier == "" || pkce.Challenge == "" {
		t.Fatalf("GeneratePKCE failed: %v %+v", err, pkce)
	}
	u := CodexAuthorizeURL("", "state123", pkce.Challenge, "")
	if !strings.Contains(u, "code_challenge_method=S256") || !strings.Contains(u, "state=state123") {
		t.Fatalf("unexpected authorize URL: %s", u)
	}
	payload := base64.RawURLEncoding.EncodeToString([]byte(`{"https://api.openai.com/auth":{"chatgpt_account_id":"acct_42"}}`))
	if got := ExtractCodexAccountID("hdr." + payload + ".sig"); got != "acct_42" {
		t.Fatalf("got account id %q, want acct_42", got)
	}
}

func TestCodexProviderRefreshesExpiredToken(t *testing.T) {
	var refreshed bool
	var gotAuth, gotAcct string
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		refreshed = true
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token":"new-tok","refresh_token":"new-ref","expires_in":3600}`))
	}))
	defer authSrv.Close()

	apiSrv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotAcct = r.Header.Get("chatgpt-account-id")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"pronto"}]}]}`))
	}))
	defer apiSrv.Close()

	var saved OAuthToken
	p := &CodexProvider{
		BaseURL: apiSrv.URL,
		AuthURL: authSrv.URL,
		Model:   "gpt-5-codex",
		Client:  apiSrv.Client(),
		Token: OAuthToken{
			AccessToken:  "old-tok",
			RefreshToken: "old-ref",
			ExpiresAt:    time.Now().Add(-10 * time.Minute).Unix(),
			AccountID:    "acct_1",
		},
		Save: func(tok OAuthToken) error {
			saved = tok
			return nil
		},
	}
	msg, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil)
	if err != nil {
		t.Fatalf("Complete failed: %v", err)
	}
	if !refreshed || saved.AccessToken != "new-tok" || gotAuth != "Bearer new-tok" || gotAcct != "" || msg.Text != "pronto" {
		t.Fatalf("refreshed=%v saved=%+v auth=%q acct=%q msg=%+v", refreshed, saved, gotAuth, gotAcct, msg)
	}
}
