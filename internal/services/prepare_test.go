package services

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"luna/internal/core"
)

func TestANewCopyIsPreparedBeforeItsAgentOpens(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	write := func(name, text string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(p.Path, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(".env", "SECRET=1")
	outside := filepath.Join(t.TempDir(), "other")
	if err := os.WriteFile(outside, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(p.Path, "link")); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"true && true", "a | b", "echo $(id)"} {
		if err := f.sessions.SetPrep(p.ID, nil, bad); !errors.Is(err, core.ErrBadCommand) {
			t.Errorf("%q: %v", bad, err)
		}
	}
	if err := f.sessions.SetPrep(p.ID, []string{"../x"}, ""); !errors.Is(err, core.ErrOutsidePath) {
		t.Errorf("outside: %v", err)
	}
	set := func(command string) {
		t.Helper()
		if err := f.sessions.SetPrep(p.ID, []string{".env", "link", "gone"}, command); err != nil {
			t.Fatal(err)
		}
	}
	set("false")
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "conversa", false, true)
	if err != nil {
		t.Fatal(err)
	}

	// A command that fails: nothing is sent, and the copy stays owed.
	if err := f.sessions.Prompt(v.ID, "oi"); !errors.Is(err, core.ErrPrepFailed) {
		t.Fatalf("prompt: %v", err)
	}
	run := f.sessions.PrepState(v.ID)
	t.Logf("%+v", run)
	if run.State != PrepFailed || run.Code != 1 || !slices.Equal(run.Skipped, []string{"link", "gone"}) {
		t.Errorf("failed run: %+v", run)
	}
	if got := f.history(t, v.ID); strings.Contains(got, "user:") {
		t.Errorf("sent anyway: %q", got)
	}

	set("touch installed")
	if err := f.sessions.Prompt(v.ID, "oi"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	for name, want := range map[string]string{".env": "SECRET=1", "installed": ""} {
		got, err := os.ReadFile(filepath.Join(v.Worktree, name))
		if err != nil || string(got) != want {
			t.Errorf("%s: %q %v", name, got, err)
		}
	}
	items, err := f.sessions.History(v.ID)
	if err != nil || items[0].Type != core.ItemPrep || !strings.HasPrefix(items[0].Title, "1 arquivo · touch installed") {
		t.Errorf("history: %+v %v", items, err)
	}
	if strings.Contains(items[0].Output, "SECRET") || f.sessions.PrepState(v.ID).State != "" {
		t.Errorf("left over: %+v", items[0])
	}
}

func TestStoppingAPreparationDoesNotOpenTheCLI(t *testing.T) {
	f := newFixture(t, "echo opened; sleep 30")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.SetPrep(p.ID, nil, "sleep 30"); err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "terminal", false, true)
	if err != nil {
		t.Fatal(err)
	}
	start := func() chan error {
		done := make(chan error, 1)
		go func() { done <- f.sessions.Start(t.Context(), v.ID, 80, 24) }()
		return done
	}
	first := start()
	eventually(t, "preparing", func() bool { return f.sessions.PrepState(v.ID).State == PrepRunning })
	second := start() // the view mounted again while the command runs
	if err := <-second; err != nil {
		t.Fatalf("second start: %v", err)
	}
	f.sessions.StopPrep(v.ID)
	if err := <-first; err != nil {
		t.Fatalf("first start: %v", err)
	}
	got, err := f.sessions.store.Session(v.ID)
	t.Logf("status after stop: %q, terminal: %q, err: %v", got.Status, f.rec.text(v.ID), err)
	if got.Status != core.StatusExited || strings.Contains(f.rec.text(v.ID), "opened") {
		t.Errorf("the CLI opened anyway: %q %q", got.Status, f.rec.text(v.ID))
	}
}
