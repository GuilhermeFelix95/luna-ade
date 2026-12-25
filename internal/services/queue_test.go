package services

import (
	"slices"
	"strings"
	"testing"

	"luna/internal/core"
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
