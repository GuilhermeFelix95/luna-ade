package sqlite

import (
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func TestSearchFTS5SpecialCasesAndNextSeq(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "fts.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()

	if _, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/p"}); err != nil {
		t.Fatal(err)
	}
	if err := s.AddSession(core.Session{
		ID: "s1", ProjectID: "p", AgentID: "claude-acp", Title: "Titulo", Branch: "feat/ab", Worktree: "/p", Status: "idle",
	}); err != nil {
		t.Fatal(err)
	}

	if next, err := s.NextSeq("s1"); err != nil || next != 0 {
		t.Fatalf("empty NextSeq = (%d, %v), want (0, nil)", next, err)
	}
	if err := s.PutItem("s1", core.Item{Seq: 0, Type: core.ItemMessage, Text: `Ação com "aspas" e a && b, seq alto`}, 1); err != nil {
		t.Fatal(err)
	}
	if err := s.PutItem("s1", core.Item{Seq: 4, Type: core.ItemUser, Text: "outra mensagem"}, 2); err != nil {
		t.Fatal(err)
	}
	if next, err := s.NextSeq("s1"); err != nil || next != 5 {
		t.Fatalf("NextSeq = (%d, %v), want (5, nil)", next, err)
	}

	// All four cases that failed with LIKE/JSON before FTS5 must match now.
	for _, q := range []string{"ação", "AÇÃO", "acao", `"aspas"`, "a && b", "seq"} {
		hits, err := s.SearchSessions(q, 30)
		if err != nil {
			t.Fatalf("SearchSessions(%q) err: %v", q, err)
		}
		if len(hits) != 1 || hits[0].SessionID != "s1" || hits[0].Match != "message" {
			t.Fatalf("SearchSessions(%q) = %+v, want 1 message hit for s1", q, hits)
		}
	}

	// Queries shorter than 3 runes match title/branch only.
	hits, err := s.SearchSessions("ab", 30)
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 1 || hits[0].Match != "branch" {
		t.Fatalf("short query 'ab' = %+v, want branch match", hits)
	}

	// Deleting session cleans FTS5 index too.
	if err := s.DeleteSession("s1"); err != nil {
		t.Fatal(err)
	}
	hits, err = s.SearchSessions("AÇÃO", 30)
	if err != nil {
		t.Fatal(err)
	}
	if len(hits) != 0 {
		t.Fatalf("expected 0 hits after DeleteSession, got %+v", hits)
	}
}

func TestDeleteSessionCleansSettingsAndCompactIfNeeded(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "cleanup.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()

	if _, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/p"}); err != nil {
		t.Fatal(err)
	}
	if err := s.AddSession(core.Session{
		ID: "s1", ProjectID: "p", AgentID: "claude-acp", Title: "T", Worktree: "/p", Status: "idle",
	}); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"question:s1", "prep_due:s1", "pushed:s1", "browser:s1", "notify"} {
		if err := s.SetSetting(k, "on"); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.DeleteSession("s1"); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"question:s1", "prep_due:s1", "pushed:s1", "browser:s1"} {
		v, err := s.Setting(k)
		if err != nil || v != "" {
			t.Fatalf("expected setting %q removed, got (%q, %v)", k, v, err)
		}
	}
	if v, err := s.Setting("notify"); err != nil || v != "on" {
		t.Fatalf("global setting 'notify' was altered: (%q, %v)", v, err)
	}
	if err := s.CompactIfNeeded(); err != nil {
		t.Fatalf("CompactIfNeeded error: %v", err)
	}
}
