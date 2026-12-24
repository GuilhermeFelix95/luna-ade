package services

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
)

func TestAConversationMovesToACopyAndKeepsItsHistory(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "conversa", false, false)
	if err != nil || v.Branch != "" {
		t.Fatalf("a conversation in the folder: %+v %v", v, err)
	}
	send := func(text string) string {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
		h := f.history(t, v.ID)
		return h[strings.LastIndex(h, "user:"+text):]
	}
	send("pedido original")
	if err := os.WriteFile(filepath.Join(f.repo, "file.txt"), []byte("sem commit\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := f.sessions.Isolate(v.ID); err != nil {
		t.Fatal(err)
	}
	moved, err := f.sessions.store.Session(v.ID)
	t.Logf("moved: %+v", moved)
	if err != nil || !strings.HasPrefix(moved.Branch, "luna/") || moved.BaseCommit == "" || !f.sessions.owns(moved.Worktree) {
		t.Fatalf("no copy: %+v %v", moved, err)
	}
	// The copy comes from the last commit; the folder keeps what was not committed.
	for dir, want := range map[string]string{moved.Worktree: "original\n", f.repo: "sem commit\n"} {
		if got, err := os.ReadFile(filepath.Join(dir, "file.txt")); err != nil || string(got) != want {
			t.Fatalf("%s: %q %v", dir, got, err)
		}
	}
	got := send("context")
	t.Log(got)
	if !strings.Contains(got, "Usuário: pedido original") {
		t.Fatalf("the history was lost: %s", got)
	}

	// Again changes nothing.
	if err := f.sessions.Isolate(v.ID); err != nil {
		t.Fatal(err)
	}
	if again, _ := f.sessions.store.Session(v.ID); again.Worktree != moved.Worktree {
		t.Fatalf("a second copy: %+v", again)
	}
}
