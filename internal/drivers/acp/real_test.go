package acp

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// TestRealAdapter runs only with LUNA_REAL_ADAPTER=/path/to/claude-agent-acp.
// It costs nothing: it uses no key, then an invalid one.
func TestRealAdapter(t *testing.T) {
	adapter := os.Getenv("LUNA_REAL_ADAPTER")
	if adapter == "" {
		t.Skip("LUNA_REAL_ADAPTER not set")
	}
	claude, err := exec.LookPath("claude")
	if err != nil {
		t.Fatal(err)
	}
	open := func(key string) (drivers.Conversation, error) {
		d := Driver{Path: adapter, Args: ClaudeArgs, Env: ClaudeEnv(os.Environ(), claude, key)}
		return d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir(), APIKey: key})
	}

	// Without a key, the user's subscription login must not be used.
	if c, err := open(""); !errors.Is(err, core.ErrAuthRequired) {
		if err == nil {
			_ = c.Stop()
		}
		t.Fatalf("no key: got %v, want auth_required", err)
	}

	c, err := open("sk-ant-invalid-test-key")
	if err != nil {
		t.Logf("invalid key refused at start: %v", err)
		return
	}
	defer func() { _ = c.Stop() }()
	c.Prompt("oi")
	for timeout := time.After(2 * time.Minute); ; {
		select {
		case ev := <-c.Events():
			switch e := ev.(type) {
			case drivers.Text:
				t.Logf("text: %q", e.Text)
			case drivers.TurnEnd:
				if !errors.Is(e.Err, core.ErrAuthRequired) {
					t.Fatalf("invalid key: got %v, want auth_required", e.Err)
				}
				return
			case drivers.Exit:
				t.Fatalf("adapter exited with %d", e.Code)
			}
		case <-timeout:
			t.Fatal("no end of turn")
		}
	}
}
