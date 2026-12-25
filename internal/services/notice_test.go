package services

import (
	"slices"
	"sync"
	"testing"

	"luna/internal/core"
)

func TestTheUserIsToldOnceWhenTheAgentIsDone(t *testing.T) {
	f := newFixture(t, "true")
	var mu sync.Mutex
	var told []Notice
	f.sessions.OnNotice = func(n Notice) {
		mu.Lock()
		defer mu.Unlock()
		told = append(told, n)
	}
	kinds := func() (all []string) {
		mu.Lock()
		defer mu.Unlock()
		for _, n := range told {
			all = append(all, n.Kind)
		}
		return all
	}
	v := f.conversation(t)
	for _, text := range []string{"wait", "um"} {
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusRunning)
	}
	if err := f.sessions.Cancel(v.ID); err != nil {
		t.Fatal(err)
	}
	// The turn with a message waiting says nothing; the last one does.
	eventually(t, "told", func() bool { return len(kinds()) > 0 })
	f.until(t, v.ID, core.StatusIdle)
	if got := kinds(); !slices.Equal(got, []string{NoticeDone}) {
		t.Fatalf("told %q", got)
	}
	mu.Lock()
	n := told[0]
	mu.Unlock()
	if n.SessionID != v.ID || n.Title != v.Title || n.Project == "" {
		t.Errorf("%+v", n)
	}
}
