package services

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func TestSessionWithNoProjectGetsAFolderThatLeavesWithIt(t *testing.T) {
	f := newFixture(t, "read line")
	v, err := f.sessions.Create("", core.AgentClaudeTerminal, "rascunho", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if v.Worktree != filepath.Join(f.data, "scratch", v.ID) || v.ProjectID != "" {
		t.Fatalf("session %+v", v)
	}
	if err := os.WriteFile(filepath.Join(v.Worktree, "nota.md"), []byte("oi"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := f.sessions.Create("", core.AgentClaudeTerminal, "x", false, true); !errors.Is(err, core.ErrNoCommits) {
		t.Errorf("isolated with no project: %v", err)
	}
	if projects, err := f.projects.List(); err != nil || len(projects) != 0 {
		t.Errorf("listed %v %v", projects, err)
	}
	if err := f.projects.Remove(""); err == nil {
		t.Error("the place of sessions with no project was removed")
	}
	if err := f.sessions.Delete(v.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(v.Worktree); !os.IsNotExist(err) {
		t.Errorf("folder left behind: %v", err)
	}
}

func TestScratchRefusesWhatIsNotASessionID(t *testing.T) {
	f := newFixture(t, "read line")
	for _, id := range []string{"", "..", "../x", "0123456789abcdeg"} {
		if _, err := f.sessions.scratch(id); !errors.Is(err, core.ErrOutsidePath) {
			t.Errorf("%q: %v", id, err)
		}
	}
}
