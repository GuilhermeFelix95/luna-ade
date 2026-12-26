package services

import (
	"bytes"
	"context"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

type recordingDriver struct {
	drivers.Converser
	mu   sync.Mutex
	cfgs []drivers.ConversationConfig
}

func (r *recordingDriver) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	r.mu.Lock()
	r.cfgs = append(r.cfgs, cfg)
	r.mu.Unlock()
	return r.Converser.Open(ctx, cfg)
}

func (r *recordingDriver) last() (drivers.ConversationConfig, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.cfgs) == 0 {
		return drivers.ConversationConfig{}, false
	}
	return r.cfgs[len(r.cfgs)-1], true
}

func TestSpareReceivesPluginsAndSystemPrompt(t *testing.T) {
	f := newFixture(t, "true")
	rec := &recordingDriver{Converser: f.sessions.agents.Chats[core.AgentClaudeACP]}
	f.sessions.agents.Chats[core.AgentClaudeACP] = rec

	// Wire the built-in worktree plugin tool so MCPURL / MCPSpareURL are active.
	var calledSession atomic.Value
	plugs := NewPlugins(f.sessions.store, t.TempDir(), false)
	t.Cleanup(plugs.Close)
	plugs.SetWorktreeRenamer(func(sessionID, branchType, slug, title string) (core.Session, error) {
		calledSession.Store(sessionID)
		return core.Session{ID: sessionID, Branch: branchType + "/" + slug, Title: title}, nil
	})
	if err := plugs.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	f.sessions.Plugins = plugs
	f.sessions.ImageDir = t.TempDir()

	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}

	// 1. Wake on an existing session passes SessionID, AttachmentDir, and PluginTools.
	v1, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "s1", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Wake(v1.ID); err != nil {
		t.Fatal(err)
	}
	var cfg1 drivers.ConversationConfig
	eventually(t, "wake spare opened", func() bool {
		var ok bool
		cfg1, ok = rec.last()
		return ok
	})
	if cfg1.SessionID != v1.ID {
		t.Fatalf("Wake SessionID = %q, want %q", cfg1.SessionID, v1.ID)
	}
	wantAttach := filepath.Join(f.sessions.ImageDir, v1.ID)
	if cfg1.AttachmentDir != wantAttach {
		t.Fatalf("Wake AttachmentDir = %q, want %q", cfg1.AttachmentDir, wantAttach)
	}
	if !strings.Contains(cfg1.PluginTools, "/mcp/") {
		t.Fatalf("Wake PluginTools = %q, want MCP URL", cfg1.PluginTools)
	}

	// 2. WakeNew mints a spare token URL and binds it to the real session when claimed.
	if err := f.sessions.WakeNew(p.ID, core.AgentClaudeACP, false, false); err != nil {
		t.Fatal(err)
	}
	var cfg2 drivers.ConversationConfig
	eventually(t, "wakenew spare opened", func() bool {
		rec.mu.Lock()
		n := len(rec.cfgs)
		rec.mu.Unlock()
		if n < 2 {
			return false
		}
		cfg2, _ = rec.last()
		return true
	})
	if !strings.Contains(cfg2.PluginTools, "/mcp/spare-") {
		t.Fatalf("WakeNew PluginTools = %q, want spare token URL", cfg2.PluginTools)
	}
	v2, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "s2", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Prompt(v2.ID, "oi"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v2.ID, core.StatusIdle)

	// Calling the spare MCP URL now resolves to v2.ID.
	body := `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"plugin__worktree-por-conversa__rename_worktree","arguments":{"type":"feat","slug":"test","title":"Test"}}}`
	resp, err := http.Post(cfg2.PluginTools, "application/json", bytes.NewBufferString(body))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if got, _ := calledSession.Load().(string); got != v2.ID {
		var buf bytes.Buffer
		_, _ = buf.ReadFrom(resp.Body)
		t.Fatalf("plugin tool received sessionID %q, want %q (status=%d body=%s)", got, v2.ID, resp.StatusCode, buf.String())
	}
}

type counting struct {
	drivers.Converser
	opened *atomic.Int32
}

func (c counting) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	c.opened.Add(1)
	return c.Converser.Open(ctx, cfg)
}

func TestAnAgentIsReadyBeforeTheFirstMessage(t *testing.T) {
	f := newFixture(t, "true")
	var opened atomic.Int32
	f.sessions.agents.Chats[core.AgentClaudeACP] = counting{f.sessions.agents.Chats[core.AgentClaudeACP], &opened}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	send := func(id, text string) {
		t.Helper()
		if err := f.sessions.Prompt(id, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, id, core.StatusIdle)
		eventually(t, "answer to "+text, func() bool { return f.rec.statusOf(id) == core.StatusIdle })
	}

	// The first message takes over the agent of the new session screen, both in
	// the project's folder and in a copy that did not exist then.
	for n, isolate := range []bool{false, true} {
		if err := f.sessions.WakeNew(p.ID, core.AgentClaudeACP, false, isolate); err != nil {
			t.Fatal(err)
		}
		eventually(t, "the spare", func() bool { return opened.Load() == int32(n+1) })
		v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "nova", false, isolate)
		if err != nil {
			t.Fatal(err)
		}
		// The window shows the new conversation before its message is sent.
		if err := f.sessions.Wake(v.ID); err != nil {
			t.Fatal(err)
		}
		send(v.ID, "oi")
		if got := opened.Load(); got != int32(n+1) {
			t.Errorf("isolate %v: opened %d agents", isolate, got)
		}
	}

	// An agent with nothing to do is stopped without a word, woken when the
	// conversation is looked at, and goes on where it was.
	opened.Store(0)
	f.sessions.spareRest = 200 * time.Millisecond
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "antiga", false, false)
	if err != nil {
		t.Fatal(err)
	}
	send(v.ID, "um")
	c := f.sessions.chat(v.ID)
	stopped := func() bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		return c.conv == nil
	}
	eventually(t, "the agent stopped", stopped)
	if got := f.rec.statusOf(v.ID); got != core.StatusIdle {
		t.Errorf("status: %q", got)
	}
	f.sessions.spareRest = time.Minute
	if err := f.sessions.Wake(v.ID); err != nil {
		t.Fatal(err)
	}
	eventually(t, "woken", func() bool { return opened.Load() == 2 })
	send(v.ID, "dois")
	t.Log(f.history(t, v.ID))
	items, err := f.sessions.History(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, i := range items {
		if i.Type == core.ItemError {
			t.Errorf("shown: %q", i.Text)
		}
	}
	if opened.Load() != 2 {
		t.Errorf("opened %d agents", opened.Load())
	}

	// One nobody takes over ends by itself — including isolate=true waiting on Later.
	f.sessions.spareRest = 100 * time.Millisecond
	if err := f.sessions.WakeNew(p.ID, core.AgentClaudeACP, false, false); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the spare gone", func() bool {
		f.sessions.mu.Lock()
		defer f.sessions.mu.Unlock()
		return len(f.sessions.spares) == 0
	})
	if err := f.sessions.WakeNew(p.ID, core.AgentClaudeACP, false, true); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the isolated spare gone", func() bool {
		f.sessions.mu.Lock()
		defer f.sessions.mu.Unlock()
		return len(f.sessions.spares) == 0
	})
}
