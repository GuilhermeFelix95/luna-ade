package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestClaudeCLIProviderRelaySingleTurnAndTools(t *testing.T) {
	var upstreamCalls int
	var gotAuth string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalls++
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"content":[
				{"type":"text","text":"Vou inspecionar."},
				{"type":"tool_use","id":"tu_1","name":"read_file","input":{"path":"main.go"}}
			],
			"stop_reason":"tool_use",
			"usage":{"input_tokens":50,"output_tokens":20}
		}`))
	}))
	defer upstream.Close()

	// Simulated claude CLI that posts to ANTHROPIC_BASE_URL/v1/messages twice;
	// the relay must forward only the first call.
	fake := filepath.Join(t.TempDir(), "claude")
	script := `#!/bin/sh
curl -sS -X POST "$ANTHROPIC_BASE_URL/v1/messages" -H "Authorization: Bearer cli-session" -H "Content-Type: application/json" -d '{"model":"claude-sonnet-4-5","messages":[]}' >/dev/null
code=$(curl -sS -o /dev/null -w "%{http_code}" -X POST "$ANTHROPIC_BASE_URL/v1/messages" -H "Authorization: Bearer cli-session" -H "Content-Type: application/json" -d '{"model":"claude-sonnet-4-5","messages":[]}')
test "$code" = "409"
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	p := &ClaudeCLIProvider{
		Binary:   fake,
		Model:    "claude-sonnet-4-5",
		Upstream: upstream.URL,
	}
	var streamed strings.Builder
	msg, err := p.Stream(context.Background(), []Message{
		{Role: "user", Text: "leia main.go"},
	}, []Tool{{Name: "read_file", Description: "read", Schema: json.RawMessage(`{"type":"object"}`)}}, func(s string) {
		streamed.WriteString(s)
	})
	if err != nil {
		t.Fatalf("Stream failed: %v", err)
	}
	if upstreamCalls != 1 {
		t.Fatalf("got %d upstream calls, want 1", upstreamCalls)
	}
	if gotAuth != "Bearer cli-session" {
		t.Fatalf("got auth %q, want Bearer cli-session", gotAuth)
	}
	if msg.Text != "Vou inspecionar." || streamed.String() != "Vou inspecionar." {
		t.Fatalf("unexpected text: msg=%q streamed=%q", msg.Text, streamed.String())
	}
	if len(msg.Calls) != 1 || msg.Calls[0].ID != "tu_1" || msg.Calls[0].Name != "read_file" {
		t.Fatalf("unexpected calls: %+v", msg.Calls)
	}
}

func TestClaudeCLIProviderMissingBinary(t *testing.T) {
	p := &ClaudeCLIProvider{Binary: "/nonexistent/claude-luna-test"}
	_, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil)
	if err == nil || !strings.Contains(err.Error(), "PATH") {
		t.Fatalf("expected missing PATH error, got %v", err)
	}
}
