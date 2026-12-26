package git

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestRawZeroOutputAndOptionalLocks(t *testing.T) {
	dir := t.TempDir()
	sh := func(args ...string) {
		t.Helper()
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	sh("init", "-q")
	if err := os.WriteFile(filepath.Join(dir, "file.txt"), []byte("a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	sh("add", ".")
	sh("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")

	// Unstaged modification produces leading space in `status --porcelain=v1 -z`.
	if err := os.WriteFile(filepath.Join(dir, "file.txt"), []byte("bb\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	dirty, err := Dirty(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !dirty["file.txt"] {
		t.Fatalf("Dirty = %v, want file.txt preserved without trimming leading space", dirty)
	}

	// Leading space in an untracked filename must not be trimmed in Changes.
	if err := os.WriteFile(filepath.Join(dir, " lead.txt"), []byte("x\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	sh("checkout", "--", "file.txt")
	changes, err := Changes(Tree{Dir: dir}, "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	if len(changes) != 1 || changes[0].Path != " lead.txt" {
		t.Fatalf("Changes = %+v, want [{Path:\" lead.txt\" Status:\"A\"}]", changes)
	}
}
