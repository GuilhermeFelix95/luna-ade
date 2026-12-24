package acp

import (
	"context"
	"os"
	"os/exec"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
)

// TestRealAdapter runs only with LUNA_REAL_ADAPTER=/path/to/claude-agent-acp.
// It needs `claude auth login` and sends no prompt, so it uses no quota.
func TestRealAdapter(t *testing.T) {
	adapter := os.Getenv("LUNA_REAL_ADAPTER")
	if adapter == "" {
		t.Skip("LUNA_REAL_ADAPTER not set")
	}
	claude, err := exec.LookPath("claude")
	if err != nil {
		t.Fatal(err)
	}
	d := Driver{Path: adapter, Mode: ClaudeMode(false), Env: ClaudeEnv(os.Environ(), claude)}
	ctx := context.Background()
	c, err := d.Open(ctx, drivers.ConversationConfig{Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = c.Stop() }()
	o := c.Options()
	if len(o.Models) < 2 || len(o.Efforts) < 2 {
		t.Fatalf("options %+v", o)
	}
	if err := c.SetOption(ctx, core.KindModel, o.Models[1].ID); err != nil {
		t.Fatal(err)
	}
	after := c.Options()
	if after.Model != o.Models[1].ID {
		t.Fatalf("model %q, want %q", after.Model, o.Models[1].ID)
	}
	t.Logf("models %d, efforts of %s: %v", len(o.Models), after.Model, after.Efforts)
}
