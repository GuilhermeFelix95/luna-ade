package agent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOpenCodeProviderRoutesAndAttachesSessionHeader(t *testing.T) {
	cases := []struct {
		name     string
		model    string
		wantPath string
		wantAuth string
		reply    string
	}{
		{
			name:     "openai-compatible default",
			model:    "opencode-go/kimi-k3",
			wantPath: "/chat/completions",
			wantAuth: "Bearer oc_test",
			reply:    `{"choices":[{"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`,
		},
		{
			name:     "anthropic claude model",
			model:    "claude-sonnet-4-5",
			wantPath: "/messages",
			wantAuth: "oc_test",
			reply:    `{"content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn"}`,
		},
		{
			name:     "google gemini model",
			model:    "gemini-2.5-pro",
			wantPath: "/models/gemini-2.5-pro:generateContent",
			wantAuth: "oc_test",
			reply:    `{"candidates":[{"content":{"role":"model","parts":[{"text":"ok"}]},"finishReason":"STOP"}]}`,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var gotPath, gotSession, gotAuth, gotAPIKey, gotGoogKey string
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				gotPath = r.URL.Path
				gotSession = r.Header.Get("x-opencode-session")
				gotAuth = r.Header.Get("Authorization")
				gotAPIKey = r.Header.Get("x-api-key")
				gotGoogKey = r.Header.Get("x-goog-api-key")
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(tc.reply))
			}))
			defer srv.Close()

			p := &OpenCodeProvider{
				BaseURL: srv.URL,
				Model:   tc.model,
				Key:     "oc_test",
				Client:  srv.Client(),
			}
			p.SetSession("sess-123")
			msg, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "hi"}}, nil)
			if err != nil {
				t.Fatalf("Complete failed: %v", err)
			}
			if msg.Text != "ok" {
				t.Fatalf("got text %q, want ok", msg.Text)
			}
			if gotPath != tc.wantPath {
				t.Fatalf("got path %q, want %q", gotPath, tc.wantPath)
			}
			if gotSession != "sess-123" {
				t.Fatalf("got x-opencode-session %q, want sess-123", gotSession)
			}
			switch tc.model {
			case "claude-sonnet-4-5":
				if gotAPIKey != tc.wantAuth {
					t.Fatalf("got x-api-key %q, want %q", gotAPIKey, tc.wantAuth)
				}
			case "gemini-2.5-pro":
				if gotGoogKey != tc.wantAuth {
					t.Fatalf("got x-goog-api-key %q, want %q", gotGoogKey, tc.wantAuth)
				}
			default:
				if gotAuth != tc.wantAuth {
					t.Fatalf("got Authorization %q, want %q", gotAuth, tc.wantAuth)
				}
			}
		})
	}
}

func TestOpenCodeProviderDefaults(t *testing.T) {
	p := &OpenCodeProvider{Model: "kimi-k3", Key: "oc_test"}
	if got := p.baseURL(); got != OpenCodeZenBaseURL {
		t.Fatalf("got default base URL %q, want %q", got, OpenCodeZenBaseURL)
	}
	p.BaseURL = OpenCodeGoBaseURL + "/"
	if got := p.baseURL(); got != OpenCodeGoBaseURL {
		t.Fatalf("got trimmed Go base URL %q, want %q", got, OpenCodeGoBaseURL)
	}
}
