package git

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseWorktreesPorcelain(t *testing.T) {
	raw := `worktree /repo
HEAD 1111111111111111111111111111111111111111
branch refs/heads/main

worktree /wt-feature
HEAD 2222222222222222222222222222222222222222
branch refs/heads/feat/test

worktree /wt-detached
HEAD 3333333333333333333333333333333333333333
detached
`
	list := parseWorktrees(raw)
	if len(list) != 3 {
		t.Fatalf("expected 3 worktrees, got %d: %+v", len(list), list)
	}
	if list[0].Path != "/repo" || list[0].Branch != "main" || list[0].Detached {
		t.Fatalf("unexpected entry 0: %+v", list[0])
	}
	if list[1].Path != "/wt-feature" || list[1].Branch != "feat/test" {
		t.Fatalf("unexpected entry 1: %+v", list[1])
	}
	if list[2].Path != "/wt-detached" || !list[2].Detached || list[2].Branch != "" {
		t.Fatalf("unexpected entry 2: %+v", list[2])
	}
}

func TestMergedBranches(t *testing.T) {
	dir := t.TempDir()
	mustRun := func(args ...string) {
		t.Helper()
		if _, err := run(dir, args...); err != nil {
			t.Fatalf("git %v: %v", args, err)
		}
	}
	mustRun("init", "-b", "main")
	mustRun("config", "user.email", "test@example.com")
	mustRun("config", "user.name", "Test")
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("1\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	mustRun("add", ".")
	mustRun("commit", "-m", "init")

	mustRun("checkout", "-b", "feat/merged")
	if err := os.WriteFile(filepath.Join(dir, "m.txt"), []byte("m\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	mustRun("add", ".")
	mustRun("commit", "-m", "merged work")

	mustRun("checkout", "main")
	mustRun("merge", "--no-ff", "feat/merged", "-m", "merge feat/merged")

	mustRun("checkout", "-b", "feat/open")
	if err := os.WriteFile(filepath.Join(dir, "o.txt"), []byte("o\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	mustRun("add", ".")
	mustRun("commit", "-m", "open work")

	mustRun("checkout", "main")

	base, merged, err := MergedBranches(dir)
	if err != nil {
		t.Fatalf("MergedBranches: %v", err)
	}
	if base != "main" {
		t.Fatalf("expected base main, got %q", base)
	}
	if !merged["feat/merged"] {
		t.Fatalf("expected feat/merged to be merged, got %+v", merged)
	}
	if merged["feat/open"] {
		t.Fatalf("expected feat/open NOT to be merged, got %+v", merged)
	}
}
