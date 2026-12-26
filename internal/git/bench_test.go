package git

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func seedLargeRepo(b *testing.B, total, modified int) string {
	b.Helper()
	dir := b.TempDir()
	runGit := func(args ...string) {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		if out, err := cmd.CombinedOutput(); err != nil {
			b.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	runGit("init", "-q")
	for i := 0; i < total; i++ {
		p := filepath.Join(dir, fmt.Sprintf("f%04d.txt", i))
		if err := os.WriteFile(p, []byte("line\n"), 0o644); err != nil {
			b.Fatal(err)
		}
	}
	runGit("add", ".")
	runGit("-c", "user.name=bench", "-c", "user.email=bench@local", "commit", "-qm", "init")
	for i := 0; i < modified; i++ {
		p := filepath.Join(dir, fmt.Sprintf("f%04d.txt", i))
		if err := os.WriteFile(p, []byte("line\nchanged\n"), 0o644); err != nil {
			b.Fatal(err)
		}
	}
	return dir
}

func BenchmarkGitLargeRepo(b *testing.B) {
	if testing.Short() {
		b.Skip("skipping 5000-file git benchmark in short mode")
	}
	dir := seedLargeRepo(b, 5000, 300)
	tree := Tree{Dir: dir}

	b.Run("Changes", func(b *testing.B) {
		for b.Loop() {
			if _, err := Changes(tree, "HEAD"); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("Dirty", func(b *testing.B) {
		for b.Loop() {
			if _, err := Dirty(dir); err != nil {
				b.Fatal(err)
			}
		}
	})
}
