package services

import (
	"context"
	"errors"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
)

func TestMessagesWaitForTheTurnToEnd(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	prompt := func(text string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
	}

	prompt("wait") // the fake agent answers only when cancelled
	f.until(t, v.ID, core.StatusRunning)
	prompt("um")
	prompt("tirar")
	prompt("dois")
	f.sessions.Unqueue(v.ID, 1, "outra coisa")
	f.sessions.Unqueue(v.ID, 1, "tirar")
	if got := f.sessions.Queue(v.ID); !slices.Equal(got, []string{"um", "dois"}) {
		t.Fatalf("queue %q", got)
	}
	// Edit and promote without cancelling the running turn.
	f.sessions.EditQueue(v.ID, 1, "errado", "nao muda")
	f.sessions.EditQueue(v.ID, 1, "dois", "dois editado")
	f.sessions.PromoteQueue(v.ID, 1, "dois editado")
	if got := f.sessions.Queue(v.ID); !slices.Equal(got, []string{"dois editado", "um"}) {
		t.Fatalf("queue after edit+promote %q", got)
	}
	// Put back in original order for the rest of the test.
	f.sessions.EditQueue(v.ID, 0, "dois editado", "dois")
	f.sessions.PromoteQueue(v.ID, 1, "um")
	if got := f.sessions.Queue(v.ID); !slices.Equal(got, []string{"um", "dois"}) {
		t.Fatalf("queue restored %q", got)
	}

	// Stopping ends only this answer: the queue goes on, one per turn.
	if err := f.sessions.Cancel(v.ID); err != nil {
		t.Fatal(err)
	}
	eventually(t, "both answered", func() bool {
		return strings.Contains(f.history(t, v.ID), "echo: dois")
	})
	got := f.history(t, v.ID)
	t.Log(got)
	if one := strings.Index(got, "echo: um"); one < 0 || one > strings.Index(got, "user:dois") {
		t.Errorf("out of order: %q", got)
	}

	// A failed turn hands the queue back instead of sending it.
	f.until(t, v.ID, core.StatusIdle)
	prompt("wait")
	f.until(t, v.ID, core.StatusRunning)
	prompt("guardada")
	f.sessions.closeChat(v.ID)()
	f.until(t, v.ID, core.StatusExited)
	f.rec.mu.Lock()
	returned := f.rec.returned[v.ID]
	f.rec.mu.Unlock()
	if !slices.Equal(returned, []string{"guardada"}) || len(f.sessions.Queue(v.ID)) != 0 {
		t.Errorf("returned %q", returned)
	}

	if err := f.sessions.Rename(v.ID, "  novo nome "); err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Rename(v.ID, " "); err == nil {
		t.Error("empty name accepted")
	}
	if all, _ := f.sessions.List(); all[0].Title != "novo nome" || all[0].Branch != v.Branch {
		t.Errorf("%+v", all[0])
	}
}

type fakeConcurrentConv struct {
	events       chan drivers.Event
	cancels      atomic.Int32
	steerable    bool
	rejectSecond bool
	mu           sync.Mutex
	prompts      []string
	steered      []string
	releaseFirst chan struct{}
}

func newFakeConcurrentConv(steerable, rejectSecond bool) *fakeConcurrentConv {
	return &fakeConcurrentConv{
		events:       make(chan drivers.Event, 16),
		steerable:    steerable,
		rejectSecond: rejectSecond,
		releaseFirst: make(chan struct{}),
	}
}

func (c *fakeConcurrentConv) Events() <-chan drivers.Event { return c.events }
func (c *fakeConcurrentConv) Prompt(text string, _ []drivers.File, _ ...string) {
	c.mu.Lock()
	c.prompts = append(c.prompts, text)
	n := len(c.prompts)
	c.mu.Unlock()
	if n == 1 {
		go func() {
			<-c.releaseFirst
			c.events <- drivers.Text{Text: "done: " + text}
			c.events <- drivers.TurnEnd{}
		}()
		return
	}
	go func() {
		if c.rejectSecond {
			c.events <- drivers.TurnEnd{Err: errors.New("session busy")}
			return
		}
		c.events <- drivers.Text{Text: "concurrent: " + text}
		c.events <- drivers.TurnEnd{}
	}()
}
func (c *fakeConcurrentConv) Steer(text string, _ []drivers.File) bool {
	if !c.steerable {
		return false
	}
	c.mu.Lock()
	c.steered = append(c.steered, text)
	c.mu.Unlock()
	return true
}
func (c *fakeConcurrentConv) Cancel() error {
	c.cancels.Add(1)
	return nil
}
func (c *fakeConcurrentConv) Respond(string, string) error                    { return nil }
func (c *fakeConcurrentConv) Options() core.ModelOptions                      { return core.ModelOptions{} }
func (c *fakeConcurrentConv) Commands(context.Context) []core.Command         { return nil }
func (c *fakeConcurrentConv) SetOption(context.Context, string, string) error { return nil }
func (c *fakeConcurrentConv) Stop() error                                     { close(c.events); return nil }
func (c *fakeConcurrentConv) Ref() string                                     { return "" }
func (c *fakeConcurrentConv) Resumed() bool                                   { return false }
func (c *fakeConcurrentConv) CanResume() bool                                 { return false }

func TestSendNowQueueDispatchesWithoutCancellingRunningTurn(t *testing.T) {
	// 1. Steerable driver (like luna-native): injects without Cancel() and stays running.
	t.Run("steerable", func(t *testing.T) {
		f := newFixture(t, "true")
		conv := newFakeConcurrentConv(true, false)
		f.sessions.agents.Chats[core.AgentClaudeACP] = converserFunc(func(context.Context, drivers.ConversationConfig) (drivers.Conversation, error) {
			return conv, nil
		})
		v := f.conversation(t)
		if err := f.sessions.Prompt(v.ID, "primeira"); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusRunning)
		_ = f.sessions.Prompt(v.ID, "urgente")
		_ = f.sessions.Prompt(v.ID, "depois")

		f.sessions.SendNowQueue(v.ID, 0, "urgente")
		if got := f.sessions.Queue(v.ID); !slices.Equal(got, []string{"depois"}) {
			t.Fatalf("queue after SendNowQueue: %q", got)
		}
		if conv.cancels.Load() != 0 {
			t.Fatalf("expected 0 cancels, got %d", conv.cancels.Load())
		}
		conv.mu.Lock()
		steered := slices.Clone(conv.steered)
		conv.mu.Unlock()
		if !slices.Equal(steered, []string{"urgente"}) {
			t.Fatalf("steered = %q, want [urgente]", steered)
		}
		close(conv.releaseFirst)
		f.until(t, v.ID, core.StatusIdle)
	})

	// 2. Concurrent ACP driver that accepts second Prompt: stays running until first finishes.
	t.Run("concurrent_acp", func(t *testing.T) {
		f := newFixture(t, "true")
		conv := newFakeConcurrentConv(false, false)
		f.sessions.agents.Chats[core.AgentClaudeACP] = converserFunc(func(context.Context, drivers.ConversationConfig) (drivers.Conversation, error) {
			return conv, nil
		})
		v := f.conversation(t)
		if err := f.sessions.Prompt(v.ID, "primeira"); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusRunning)
		_ = f.sessions.Prompt(v.ID, "urgente")

		f.sessions.SendNowQueue(v.ID, 0, "urgente")
		eventually(t, "concurrent answered", func() bool {
			return strings.Contains(f.history(t, v.ID), "concurrent: urgente")
		})
		if conv.cancels.Load() != 0 {
			t.Fatalf("expected 0 cancels, got %d", conv.cancels.Load())
		}
		cur, err := f.sessions.store.Session(v.ID)
		if err != nil {
			t.Fatal(err)
		}
		if cur.Status != core.StatusRunning {
			t.Fatalf("status while first still runs = %q, want running", cur.Status)
		}
		close(conv.releaseFirst)
		f.until(t, v.ID, core.StatusIdle)
	})

	// 3. ACP driver that rejects concurrent Prompt: returns message to front of queue without cancelling.
	t.Run("reject_fallback_to_front", func(t *testing.T) {
		f := newFixture(t, "true")
		conv := newFakeConcurrentConv(false, true)
		f.sessions.agents.Chats[core.AgentClaudeACP] = converserFunc(func(context.Context, drivers.ConversationConfig) (drivers.Conversation, error) {
			return conv, nil
		})
		v := f.conversation(t)
		if err := f.sessions.Prompt(v.ID, "primeira"); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusRunning)
		_ = f.sessions.Prompt(v.ID, "urgente")
		_ = f.sessions.Prompt(v.ID, "depois")

		f.sessions.SendNowQueue(v.ID, 0, "urgente")
		eventually(t, "urgente returned to front of queue", func() bool {
			return slices.Equal(f.sessions.Queue(v.ID), []string{"urgente", "depois"})
		})
		if conv.cancels.Load() != 0 {
			t.Fatalf("expected 0 cancels, got %d", conv.cancels.Load())
		}
		cur, err := f.sessions.store.Session(v.ID)
		if err != nil {
			t.Fatal(err)
		}
		if cur.Status != core.StatusRunning {
			t.Fatalf("status after rejection = %q, want running", cur.Status)
		}
		conv.rejectSecond = false
		close(conv.releaseFirst)
		eventually(t, "urgente sent after first turn ends", func() bool {
			return strings.Contains(f.history(t, v.ID), "concurrent: urgente")
		})
		f.until(t, v.ID, core.StatusIdle)
	})
}

type converserFunc func(context.Context, drivers.ConversationConfig) (drivers.Conversation, error)

func (fn converserFunc) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	return fn(ctx, cfg)
}
