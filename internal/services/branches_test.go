package services

import (
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func TestWorktreesMarksCurrentAndActiveSession(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "tarefa ativa", false, true)
	if err != nil {
		t.Fatal(err)
	}
	f.sessions.setStatus(v.ID, core.StatusRunning, 0)

	list, err := f.sessions.Worktrees(p.ID, v.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) < 2 {
		t.Fatalf("expected at least 2 worktrees (main + session), got %+v", list)
	}
	var foundCurrent, foundMain bool
	for _, wt := range list {
		if filepath.Clean(wt.Path) == filepath.Clean(v.Worktree) {
			foundCurrent = true
			if !wt.Current || !wt.Active || wt.SessionID != v.ID || wt.SessionStatus != core.StatusRunning {
				t.Fatalf("expected active current session worktree, got %+v", wt)
			}
		}
		if filepath.Clean(wt.Path) == filepath.Clean(f.repo) {
			foundMain = true
			if wt.Active {
				t.Fatalf("expected main repo worktree inactive, got %+v", wt)
			}
		}
	}
	if !foundCurrent || !foundMain {
		t.Fatalf("missing expected worktrees: %+v", list)
	}
}

func TestPendingMergeIsKnown(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "pending", false, true)
	if err != nil {
		t.Fatal(err)
	}
	m, err := f.sessions.MergedSessions()
	if value, ok := m[v.ID]; err != nil || !ok || value {
		t.Fatalf("pending indistinguishable from missing: %v %v", m, err)
	}
	gitIn(t, v.Worktree, "commit", "--allow-empty", "-m", "test")
	gitIn(t, f.repo, "merge", "--ff-only", v.Branch)
	m, err = f.sessions.MergedSessions()
	if err != nil || !m[v.ID] {
		t.Fatalf("merged: %v %v", m, err)
	}
}
