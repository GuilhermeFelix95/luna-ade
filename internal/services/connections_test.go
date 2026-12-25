package services

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
)

func fakeCLI(t *testing.T, paths *Paths, program, script string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), program)
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script+"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := paths.Choose(program, path); err != nil {
		t.Fatal(err)
	}
}

func TestConnectionsAskEachCLI(t *testing.T) {
	paths := NewPaths(newFixture(t, "true").sessions.store)
	t.Setenv("HOME", t.TempDir())
	t.Setenv("PATH", "")
	fakeCLI(t, paths, ProgramClaude, `echo '{"loggedIn": true}'`)
	fakeCLI(t, paths, ProgramCodex, `echo 'Not logged in'; exit 1`)
	fakeCLI(t, paths, ProgramOpenCode, `echo 'No authenticated integrations'`)
	fakeCLI(t, paths, ProgramAntigravity, `exit 1`)
	if got := paths.Connections(); got != (Connections{Connected, Disconnected, Disconnected, Disconnected}) {
		t.Fatalf("%+v", got)
	}
	if err := paths.Choose(ProgramCodex, "/nowhere/codex"); err != nil {
		t.Fatal(err)
	}
	if got := paths.Connections().Codex; got != Missing {
		t.Fatal(got)
	}
}

type loginRecorder struct {
	mu   sync.Mutex
	out  strings.Builder
	exit chan int
}

func (r *loginRecorder) LoginOutput(data []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.out.Write(data)
}
func (r *loginRecorder) LoginExit(code int) { r.exit <- code }

func TestLoginRunsOnlyTheCLIsOwnLogin(t *testing.T) {
	paths := NewPaths(newFixture(t, "true").sessions.store)
	fakeCLI(t, paths, ProgramCodex, `echo "args: $*"; read answer; echo "got $answer"`)
	sink := &loginRecorder{exit: make(chan int, 4)}
	login := NewLogin(paths, sink, func(path string, args []string) drivers.Driver {
		return terminal.Driver{Path: path, Args: args}
	})
	defer login.Stop()
	if err := login.Start(ProgramClaude, 80, 20); err == nil {
		t.Fatal("claude login offered")
	}
	if err := login.Start(ProgramCodex, 80, 20); err != nil {
		t.Fatal(err)
	}
	if err := login.Write("ok\n"); err != nil {
		t.Fatal(err)
	}
	select {
	case code := <-sink.exit:
		sink.mu.Lock()
		defer sink.mu.Unlock()
		if got := sink.out.String(); code != 0 || !strings.Contains(got, "args: login") || !strings.Contains(got, "got ok") {
			t.Fatalf("exit %d: %q", code, got)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("login did not end")
	}
}
