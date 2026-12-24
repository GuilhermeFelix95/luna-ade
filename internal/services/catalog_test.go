package services

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
)

type brokenChat struct{}

func (brokenChat) Open(context.Context, drivers.ConversationConfig) (drivers.Conversation, error) {
	return nil, errors.New("broken")
}

func TestListsAreShownFromTheSavedCopyAndRevalidated(t *testing.T) {
	f := newFixture(t, "true")
	first, err := f.sessions.Options(core.AgentClaudeACP, "")
	if err != nil {
		t.Fatal(err)
	}
	f.sessions.Shutdown()

	// A new run of Luna over the same database.
	run := func(chat drivers.Converser, changed chan string) *Sessions {
		s, err := NewSessions(f.sessions.store, Agents{Chats: map[string]drivers.Converser{core.AgentClaudeACP: chat}},
			f.rec, filepath.Join(f.data, "worktrees"))
		if err != nil {
			t.Fatal(err)
		}
		s.OnCatalog = func(agentID string) { changed <- agentID }
		t.Cleanup(s.Shutdown)
		return s
	}

	// With an agent that cannot open, what was saved is still there.
	s := run(brokenChat{}, make(chan string, 1))
	o, err := s.Options(core.AgentClaudeACP, "")
	t.Logf("saved copy: %+v %v", o, err)
	if err != nil || len(o.Models) != len(first.Models) || o.Model != first.Model {
		t.Fatalf("saved copy %+v, %v", o, err)
	}
	commands, err := s.Commands(core.AgentClaudeACP, "")
	if err != nil || len(commands) != 3 || commands[2].Call != "$review-skill" {
		t.Fatalf("commands %+v, %v", commands, err)
	}
	s.Shutdown()

	// An outdated copy is shown, then replaced by what the agent says now.
	key := "catalog " + core.AgentClaudeACP + " "
	saved, err := f.sessions.store.Setting(key)
	if err != nil || saved == "" {
		t.Fatalf("nothing saved: %v", err)
	}
	if err := f.sessions.store.SetSetting(key, strings.ReplaceAll(saved, `"small"`, `"gone"`)); err != nil {
		t.Fatal(err)
	}
	changed := make(chan string, 1)
	s = run(f.sessions.agents.Chats[core.AgentClaudeACP], changed)
	if o, err = s.Options(core.AgentClaudeACP, ""); err != nil || o.Models[1].ID != "gone" {
		t.Fatalf("outdated copy %+v, %v", o, err)
	}
	eventually(t, "a change to be told", func() bool { return len(changed) == 1 })
	if o, err = s.Options(core.AgentClaudeACP, ""); err != nil || o.Models[1].ID != "small" {
		t.Fatalf("after revalidating %+v, %v", o, err)
	}
}
