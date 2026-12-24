package services

import (
	"testing"

	"luna/internal/core"
)

func TestModelAndEffortAreChosenAndRemembered(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	answer := func(want string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, "model"); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
		h := f.history(t, v.ID)
		t.Log(h)
		if got := h[len(h)-len(want)-1 : len(h)-1]; got != want {
			t.Fatalf("agent uses %q, want %q", got, want)
		}
	}
	choose := func(sessionID, kind, value string) core.ModelOptions {
		t.Helper()
		o, err := f.sessions.Choose(v.AgentID, sessionID, kind, value)
		if err != nil {
			t.Fatal(err)
		}
		return o
	}

	// Before the agent runs, the lists come from a probe.
	o, err := f.sessions.Options(v.AgentID, v.ID)
	if err != nil {
		t.Fatal(err)
	}
	if o.Model != "big" || len(o.Models) != 3 || len(o.Efforts) != 2 {
		t.Fatalf("options %+v", o)
	}
	if o = choose(v.ID, core.KindEffort, "high"); o.Effort != "high" {
		t.Fatalf("effort %+v", o)
	}
	answer("big high")

	// With the agent running, the change holds for the next message.
	if o = choose(v.ID, core.KindModel, "small"); o.Model != "small" || len(o.Efforts) != 0 {
		t.Fatalf("options %+v", o)
	}
	// The new model gets a new conversation, and this one has no effort levels.
	answer("small low")

	// A refused change keeps the previous model, also for the next agent.
	if _, err := f.sessions.Choose(v.AgentID, v.ID, core.KindModel, "broken"); err == nil {
		t.Fatal("refused model was accepted")
	}
	f.sessions.closeChat(v.ID)()
	answer("small low") // this model has no effort: the agent's own is kept

	// A remembered value the agent no longer offers falls back to its default.
	if err := f.sessions.store.SetSetting(v.AgentID+"_model", "gone"); err != nil {
		t.Fatal(err)
	}
	f.sessions.closeChat(v.ID)()
	answer("big high")
}
