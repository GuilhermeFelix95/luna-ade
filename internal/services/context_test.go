package services

import (
	"testing"

	"luna/internal/core"
)

func TestContextUsageFollowsTheAgentAndResetsWithTheModel(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if got := f.sessions.Context(v.ID); got != (core.ContextUsage{}) {
		t.Fatalf("usage before any message: %+v", got)
	}
	if err := f.sessions.Prompt(v.ID, "usage"); err != nil {
		t.Fatal(err)
	}
	want := core.ContextUsage{Used: 110000, Size: 272000}
	eventually(t, "the usage", func() bool { return f.sessions.Context(v.ID) == want })
	f.until(t, v.ID, core.StatusIdle)

	if _, err := f.sessions.Choose(v.AgentID, v.ID, core.KindModel, "small"); err != nil {
		t.Fatal(err)
	}
	if got := f.sessions.Context(v.ID); got != (core.ContextUsage{}) {
		t.Fatalf("usage of the old model is still shown: %+v", got)
	}
}
