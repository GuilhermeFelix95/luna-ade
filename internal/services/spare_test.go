package services

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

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
