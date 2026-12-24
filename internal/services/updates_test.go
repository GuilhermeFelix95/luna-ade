package services

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func TestNewVersionsAreOfferedAndInstalledOnRequest(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	paths := NewPaths(f.sessions.store)

	// Programs that keep their version in a file; "update" writes the next one,
	// except codex, whose updater does nothing.
	dir := t.TempDir()
	install := func(program, current, onUpdate string) {
		path := filepath.Join(dir, program)
		script := "#!/bin/sh\nif [ \"$1\" = update ]; then " + onUpdate + "; else cat \"$0.v\"; fi\n"
		if err := os.WriteFile(path, []byte(script), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path+".v", []byte(current+" (Code)\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := paths.Choose(program, path); err != nil {
			t.Fatal(err)
		}
	}
	install(ProgramClaude, "2.1.353", `echo 2.1.400 > "$0.v"`)
	install(ProgramCodex, "0.179.0", "true")

	latest := map[string]string{
		"/@anthropic-ai/claude-code/latest": `{"version":"2.1.400"}`,
		"/@openai/codex/latest":             `{"version":"0.180.0"}`,
	}
	registry := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Log("asked", r.URL.Path)
		_, _ = w.Write([]byte(latest[r.URL.Path]))
	}))
	defer registry.Close()
	u := NewUpdates(paths, f.sessions)
	u.registry = registry.URL

	got := u.Check()
	t.Logf("offered %+v", got)
	if len(got) != 2 || got[0] != (Update{"claude", "Claude Code", "2.1.353", "2.1.400"}) || got[1].Latest != "0.180.0" {
		t.Fatalf("offered %+v", got)
	}

	// A running conversation resumes on the new program, with nothing lost.
	send := func(text string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
	}
	send("antes")
	before := f.sessions.chat(v.ID).done
	after, err := u.Run(ProgramClaude)
	if err != nil || after != "2.1.400" {
		t.Fatalf("update: %q %v", after, err)
	}
	send("context")
	h := f.history(t, v.ID)
	t.Log(h)
	if f.sessions.chat(v.ID).done == before {
		t.Fatal("the old process went on")
	}
	if ref, _ := f.sessions.store.AgentRef(v.ID); ref == "" {
		t.Fatal("the conversation was forgotten")
	}

	if _, err := u.Run(ProgramCodex); err != core.ErrUpdateFailed {
		t.Fatalf("an updater that changed nothing: %v", err)
	}
	if _, err := u.Run("sh"); err != core.ErrNotFound {
		t.Fatalf("an unknown program: %v", err)
	}

	// Offline, nothing is offered.
	latest = nil
	if got := u.Check(); len(got) != 0 {
		t.Fatalf("offered %+v", got)
	}
}

func TestNewerComparesNumbers(t *testing.T) {
	if !newer("2.1.400", "2.1.99") || newer("2.1.99", "2.1.400") || newer("2.1.1", "2.1.1") || newer("", "1.0.0") {
		t.Fatal("wrong order")
	}
}
