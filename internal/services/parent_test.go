package services

import (
	"errors"
	"testing"

	"luna/internal/core"
)

func TestSetParentPersistsOnlyWorktreeUnderFolderSession(t *testing.T) {
	f := newFixture(t, "true")
	s := f.sessions
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	main, err := s.Create(p.ID, core.AgentClaudeACP, "principal", false, false)
	if err != nil {
		t.Fatal(err)
	}
	thread, err := s.Create(p.ID, core.AgentClaudeACP, "tarefa", false, true)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetParent(main.ID, thread.ID); !errors.Is(err, core.ErrNotFound) {
		t.Fatalf("a folder session became a thread: %v", err)
	}
	if err := s.SetParent(thread.ID, main.ID); err != nil {
		t.Fatal(err)
	}
	got, err := s.store.Session(thread.ID)
	if err != nil || got.ParentID != main.ID {
		t.Fatalf("parent = %q, %v; want %q", got.ParentID, err, main.ID)
	}
}
