package services

import (
	"testing"

	"luna/internal/core"
)

func TestDetectActiveWorktree(t *testing.T) {
	paths := []string{
		"/home/user/Luna ADE",
		"/home/user/Luna ADE-sidebar-visuals",
	}

	items := []core.Item{
		{Seq: 1, Input: `{"Path":"/home/user/Luna ADE/frontend/src/App.svelte"}`},
		{Seq: 2, Input: `{"Path":"/home/user/Luna ADE-sidebar-visuals/internal/git/branch.go"}`},
	}

	got := detectActiveWorktree(items, paths)
	if got != "/home/user/Luna ADE-sidebar-visuals" {
		t.Fatalf("expected sidebar worktree, got %q", got)
	}

	// Ensure a suffix sibling never falsely matches the shorter prefix path.
	onlyMain := []string{"/home/user/Luna ADE"}
	got = detectActiveWorktree(items[1:], onlyMain)
	if got != "" {
		t.Fatalf("expected no match for prefix-only path, got %q", got)
	}

	// Ensure exact path match at end of string works.
	exact := []core.Item{{Seq: 3, Title: "cd /home/user/Luna ADE"}}
	got = detectActiveWorktree(exact, paths)
	if got != "/home/user/Luna ADE" {
		t.Fatalf("expected main worktree match, got %q", got)
	}
}

func TestInferBranchName(t *testing.T) {
	cases := []struct {
		title string
		id    string
		want  string
	}{
		{"Corrigir erro no login", "abcdef12", "fix/corrigir-erro-no-login"},
		{"Refatorar parser de markdown", "abcdef12", "refactor/refatorar-parser-de-markdown"},
		{"Modal de novidades e tema", "abcdef12", "feat/modal-de-novidades-e-tema"},
		{"Sessão abcd", "abcdef12", "feat/task-abcdef"},
		{"", "12345678", "feat/task-123456"},
	}
	for _, tc := range cases {
		if got := inferBranchName(tc.title, tc.id); got != tc.want {
			t.Errorf("inferBranchName(%q, %q) = %q, want %q", tc.title, tc.id, got, tc.want)
		}
	}
}
