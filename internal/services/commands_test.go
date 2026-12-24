package services

import (
	"strings"
	"testing"

	"luna/internal/core"
)

func TestAtCommandsAreListedAndSentAsTheAgentTakesThem(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	before, err := f.sessions.Commands(v.AgentID, v.ID)
	t.Logf("before the session runs: %+v %v", before, err)
	if err != nil || len(before) != 3 || before[2].Name != "review-skill" || before[2].Call != "$review-skill" {
		t.Fatalf("commands %+v, %v", before, err)
	}

	const typed = "@craft a tela, @review-skill e @naoexiste a@craft"
	if err := f.sessions.Prompt(v.ID, typed); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	h := f.history(t, v.ID)
	t.Log(h)
	for _, want := range []string{
		"user:" + typed, // the conversation keeps what was typed
		"message:echo: /craft a tela, $review-skill e @naoexiste a@craft",
	} {
		if !strings.Contains(h, want+"\n") {
			t.Fatalf("history lacks %q", want)
		}
	}
}
