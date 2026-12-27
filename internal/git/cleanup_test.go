package git

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestRemoveIntegratedCopyWithIgnoredFiles(t *testing.T) {
	shared := t.TempDir() // what a linked dependency points at
	for name, c := range map[string]struct {
		files   map[string]string // ignored files written in the copy
		link    bool
		removed bool
	}{
		"dependencies and builds": {files: map[string]string{"web/node_modules/a/i.js": "x", "dist/app": "x"}, removed: true},
		"a file copied unchanged": {files: map[string]string{".env": "A=1"}, removed: true},
		"a file edited here":      {files: map[string]string{".env": "A=2"}},
		"a file only here":        {files: map[string]string{"local.db": "x"}},
		"a linked dependency":     {link: true, removed: true},
	} {
		t.Run(name, func(t *testing.T) {
			repo, path := t.TempDir(), filepath.Join(t.TempDir(), "copy")
			git := func(dir string, args ...string) {
				t.Helper()
				cmd := exec.Command("git", append([]string{"-C", dir, "-c", "user.name=t", "-c", "user.email=t@t"}, args...)...)
				if out, err := cmd.CombinedOutput(); err != nil {
					t.Fatalf("git %v: %v: %s", args, err, out)
				}
			}
			write := func(dir, file, text string) {
				t.Helper()
				full := filepath.Join(dir, file)
				if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(full, []byte(text), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			git(repo, "init", "-q", "-b", "main")
			write(repo, ".gitignore", "node_modules\ndist/\n.env\n*.db\n")
			git(repo, "add", ".")
			git(repo, "commit", "-qm", "base")
			base, err := Head(repo)
			if err != nil {
				t.Fatal(err)
			}
			git(repo, "worktree", "add", "-q", "-b", "feat/x", path)
			write(path, "done.txt", "x")
			git(path, "add", ".")
			git(path, "commit", "-qm", "work")
			git(repo, "merge", "-q", "--no-ff", "feat/x", "-m", "merge")
			write(repo, ".env", "A=1")
			for file, text := range c.files {
				write(path, file, text)
			}
			if c.link {
				write(shared, "keep.js", "x")
				if err := os.Symlink(shared, filepath.Join(path, "node_modules")); err != nil {
					t.Skip("no symlinks here")
				}
			}
			if got := RemoveIntegratedCopy(repo, path, "feat/x", base); got != c.removed {
				t.Fatalf("removed %v, want %v", got, c.removed)
			}
			if c.link {
				if _, err := os.Stat(filepath.Join(shared, "keep.js")); err != nil {
					t.Fatal("the linked folder was emptied:", err)
				}
			}
		})
	}
}
