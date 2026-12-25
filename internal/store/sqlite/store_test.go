package sqlite

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"luna/internal/core"
)

func TestOpenIsPrivateDurableAndGuardsProjects(t *testing.T) {
	name := "data dir?#"
	if runtime.GOOS == "windows" {
		name = "data dir #%" // "?" cannot be in a name there
	}
	path := filepath.Join(t.TempDir(), name, "luna.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AddProject(core.Project{ID: "p1", Name: "api", Path: "/src/api", CreatedAt: 1})
	if err != nil {
		t.Fatal(err)
	}
	if again, err := s.AddProject(core.Project{ID: "p2", Name: "api", Path: "/src/api"}); err != nil || again.ID != p.ID {
		t.Fatalf("same path added twice: %+v %v", again, err)
	}
	v := core.Session{ID: "s1", ProjectID: p.ID, AgentID: core.AgentClaudeTerminal, Status: core.StatusRunning}
	if err := s.AddSession(v); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProject(p.ID); !errors.Is(err, core.ErrHasSessions) {
		t.Fatalf("got %v, want project_has_sessions", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}

	modes := map[string]os.FileMode{path: 0o600, filepath.Dir(path): 0o700}
	if runtime.GOOS == "windows" {
		modes = nil // access there is by the user's folder, not by mode
		if _, err := os.Stat(path); err != nil {
			t.Fatalf("not created where asked: %v", err)
		}
	}
	for file, want := range modes {
		info, err := os.Stat(file)
		if err != nil {
			t.Fatal(err)
		}
		if got := info.Mode().Perm(); got != want {
			t.Errorf("%s: mode %o, want %o", file, got, want)
		}
	}

	s, err = Open(path) // migrations must not run twice
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	if err := s.ExitAll(); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Session("s1"); err != nil || got.Status != core.StatusExited {
		t.Fatalf("got %+v %v, want exited", got, err)
	}
}

func TestNativeStateFollowsSessionLifecycle(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	p, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/project"})
	if err != nil {
		t.Fatal(err)
	}
	if err = s.AddSession(core.Session{ID: "s", ProjectID: p.ID, AgentID: core.AgentLuna, Status: core.StatusIdle}); err != nil {
		t.Fatal(err)
	}
	if err = s.SetNativeState("s", "history", "private"); err != nil {
		t.Fatal(err)
	}
	if err = s.SetNativeState("s", "usage", "usage"); err != nil {
		t.Fatal(err)
	}
	if got, err := s.NativeState("s", "history"); err != nil || got != "private" {
		t.Fatalf("history=%q err=%v", got, err)
	}
	if err = s.DeleteSession("s"); err != nil {
		t.Fatal(err)
	}
	if got, err := s.NativeState("s", "history"); err != nil || got != "" {
		t.Fatalf("state survived deletion: %q %v", got, err)
	}
	if err = s.SetNativeState("s", "history", "x"); err == nil {
		t.Fatal("state accepted for deleted session")
	}
}

func TestItemsPageReturnsOrderedSlices(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	p, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/project"})
	if err != nil {
		t.Fatal(err)
	}
	if err = s.AddSession(core.Session{ID: "s", ProjectID: p.ID, AgentID: core.AgentLuna, Status: core.StatusIdle}); err != nil {
		t.Fatal(err)
	}
	for seq := 1; seq <= 5; seq++ {
		if err = s.PutItem("s", core.Item{Seq: seq, Type: core.ItemMessage, Text: "m"}, int64(seq)); err != nil {
			t.Fatal(err)
		}
	}
	got, hasMore, err := s.ItemsPage("s", 0, 2)
	if err != nil || !hasMore || len(got) != 2 || got[0].Seq != 4 || got[1].Seq != 5 {
		t.Fatalf("latest page: got=%+v hasMore=%v err=%v", got, hasMore, err)
	}
	older, hasMore, err := s.ItemsPage("s", 4, 2)
	if err != nil || !hasMore || len(older) != 2 || older[0].Seq != 2 || older[1].Seq != 3 {
		t.Fatalf("older page: got=%+v hasMore=%v err=%v", older, hasMore, err)
	}
	first, hasMore, err := s.ItemsPage("s", 2, 2)
	if err != nil || hasMore || len(first) != 1 || first[0].Seq != 1 {
		t.Fatalf("first page: got=%+v hasMore=%v err=%v", first, hasMore, err)
	}
}

func TestPinAndSearchSessions(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	p, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/project"})
	if err != nil {
		t.Fatal(err)
	}
	if err = s.AddSession(core.Session{ID: "s1", ProjectID: p.ID, AgentID: core.AgentLuna, Title: "Auth refactor", Branch: "feat/auth", Status: core.StatusIdle, UpdatedAt: 10}); err != nil {
		t.Fatal(err)
	}
	if err = s.AddSession(core.Session{ID: "s2", ProjectID: p.ID, AgentID: core.AgentLuna, Title: "UI polish", Branch: "feat/ui", Status: core.StatusIdle, UpdatedAt: 20}); err != nil {
		t.Fatal(err)
	}
	if err = s.PutItem("s2", core.Item{Seq: 1, Type: core.ItemUser, Text: "melhorar o botao de login"}, 20); err != nil {
		t.Fatal(err)
	}
	if err = s.Pin("s1", 100); err != nil {
		t.Fatal(err)
	}
	got, err := s.Session("s1")
	if err != nil || got.PinnedAt != 100 {
		t.Fatalf("pin: got=%+v err=%v", got, err)
	}
	// Empty query returns pinned first, then updated_at desc.
	hits, err := s.SearchSessions("", 10)
	if err != nil || len(hits) != 2 || hits[0].SessionID != "s1" || hits[1].SessionID != "s2" {
		t.Fatalf("empty search: %+v err=%v", hits, err)
	}
	// Branch match.
	hits, err = s.SearchSessions("feat/auth", 10)
	if err != nil || len(hits) != 1 || hits[0].SessionID != "s1" || hits[0].Match != "branch" {
		t.Fatalf("branch search: %+v err=%v", hits, err)
	}
	// Message match.
	hits, err = s.SearchSessions("botao", 10)
	if err != nil || len(hits) != 1 || hits[0].SessionID != "s2" || hits[0].Match != "message" || hits[0].Snippet == "" {
		t.Fatalf("message search: %+v err=%v", hits, err)
	}
	// JSON key alone must not count as a message hit.
	hits, err = s.SearchSessions("requestId", 10)
	if err != nil || len(hits) != 0 {
		t.Fatalf("json key leaked into search: %+v err=%v", hits, err)
	}
	if err = s.Pin("s1", 0); err != nil {
		t.Fatal(err)
	}
	got, err = s.Session("s1")
	if err != nil || got.PinnedAt != 0 {
		t.Fatalf("unpin: got=%+v err=%v", got, err)
	}
}
