package agent

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAntigravityCLIProviderStreamJSON(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "agy")
	script := `#!/bin/sh
echo '{"type":"text","delta":"Olá "}'
echo '{"type":"text","delta":"Antigravity!"}'
echo '{"type":"result","result":"Olá Antigravity!","usage":{"input_tokens":12,"output_tokens":4,"cached_tokens":2}}'
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	var streamed strings.Builder
	p := &AntigravityCLIProvider{Binary: fake, Model: "gemini-2.5-pro"}
	msg, err := p.Stream(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil, func(s string) {
		streamed.WriteString(s)
	})
	if err != nil {
		t.Fatalf("Stream failed: %v", err)
	}
	if msg.Text != "Olá Antigravity!" || streamed.String() != "Olá Antigravity!" {
		t.Fatalf("unexpected text: msg=%q streamed=%q", msg.Text, streamed.String())
	}
	if msg.Usage == nil || msg.Usage.InputTokens != 12 || msg.Usage.OutputTokens != 4 || msg.Usage.CachedTokens != 2 {
		t.Fatalf("unexpected usage: %+v", msg.Usage)
	}
}

func TestAntigravityCLIProviderMissingBinary(t *testing.T) {
	p := &AntigravityCLIProvider{Binary: "/nonexistent/agy-luna-test"}
	_, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil)
	if err == nil || !strings.Contains(err.Error(), "PATH") {
		t.Fatalf("expected missing PATH error, got %v", err)
	}
}
