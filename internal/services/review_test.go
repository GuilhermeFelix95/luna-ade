package services

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
)

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func (f fixture) files(t *testing.T, id string) string {
	t.Helper()
	files, err := f.sessions.Files(id)
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for _, file := range files {
		b.WriteString(file.Status + " " + file.Path)
		if file.Accepted {
			b.WriteString(" ok")
		}
		b.WriteString("; ")
	}
	return b.String()
}

func (f fixture) diff(t *testing.T, id, file string) Diff {
	t.Helper()
	d, err := f.sessions.FileDiff(id, file)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func (f fixture) backups(t *testing.T, id string) map[string]string {
	t.Helper()
	found := map[string]string{}
	root := filepath.Join(f.data, "backups", id)
	_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			content, _ := os.ReadFile(path)
			rel, _ := filepath.Rel(root, path)
			_, name, _ := strings.Cut(filepath.ToSlash(rel), "/")
			found[name] = string(content)
		}
		return nil
	})
	return found
}

// The acceptance criterion of M4: accept and reject per file, with a backup.
func TestReviewAcceptsAndRejectsPerFile(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	at := func(name string) string { return filepath.Join(v.Worktree, name) }
	if got := f.files(t, v.ID); got != "" {
		t.Fatalf("clean worktree lists %q", got)
	}
	write(t, at("file.txt"), "changed\n")
	write(t, at("new dir/[a]*.txt"), "new\n") // names with glob characters
	write(t, at("staged.txt"), "staged\n")
	// Staged or committed by the agent is not accepted by the user.
	gitIn(t, v.Worktree, "add", "staged.txt")
	gitIn(t, v.Worktree, "commit", "-qm", "by the agent")
	if got := f.files(t, v.ID); got != "M file.txt; A new dir/[a]*.txt; A staged.txt; " {
		t.Fatalf("got %q", got)
	}

	d := f.diff(t, v.ID, "file.txt")
	if !strings.Contains(d.Text, "-original\n+changed") {
		t.Errorf("diff %q", d.Text)
	}
	if n := f.diff(t, v.ID, "new dir/[a]*.txt"); !strings.Contains(n.Text, "+new") {
		t.Errorf("untracked diff %q", n.Text)
	}
	if err := f.sessions.Accept(v.ID, "file.txt", d.Fingerprint); err != nil {
		t.Fatal(err)
	}
	if got := f.files(t, v.ID); !strings.HasPrefix(got, "M file.txt ok; ") {
		t.Fatalf("got %q", got)
	}
	if staged := gitIn(t, v.Worktree, "diff", "--cached", "--name-only"); staged != "file.txt\n" {
		t.Errorf("staged %q", staged)
	}

	// Changed after being accepted: pending again, and a stale view cannot act.
	write(t, at("file.txt"), "changed again\n")
	if got := f.files(t, v.ID); !strings.HasPrefix(got, "M file.txt; ") {
		t.Fatalf("got %q", got)
	}
	for _, act := range []func(string, string, string) error{f.sessions.Accept, f.sessions.Reject} {
		if err := act(v.ID, "file.txt", d.Fingerprint); !errors.Is(err, core.ErrFileChanged) {
			t.Fatalf("got %v, want file_changed", err)
		}
	}

	for _, name := range []string{"file.txt", "new dir/[a]*.txt", "staged.txt"} {
		if err := f.sessions.Reject(v.ID, name, f.diff(t, v.ID, name).Fingerprint); err != nil {
			t.Fatal(name, err)
		}
	}
	if got := f.files(t, v.ID); got != "" {
		t.Fatalf("after rejecting all: %q", got)
	}
	if content, _ := os.ReadFile(at("file.txt")); string(content) != "original\n" {
		t.Errorf("file.txt %q", content)
	}
	want := map[string]string{"file.txt": "changed again\n", "new dir/[a]*.txt": "new\n", "staged.txt": "staged\n"}
	got := f.backups(t, v.ID)
	for name, content := range want {
		if got[name] != content {
			t.Errorf("backup of %q = %q", name, got[name])
		}
	}
}

func TestReviewRestoresDeletedFile(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	file := filepath.Join(v.Worktree, "file.txt")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if got := f.files(t, v.ID); got != "D file.txt; " {
		t.Fatalf("got %q", got)
	}
	if err := f.sessions.Reject(v.ID, "file.txt", f.diff(t, v.ID, "file.txt").Fingerprint); err != nil {
		t.Fatal(err)
	}
	if content, _ := os.ReadFile(file); string(content) != "original\n" {
		t.Errorf("got %q", content)
	}
}

// The agent controls the worktree: nothing outside it may be read or removed.
func TestReviewStaysInsideTheWorktree(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	outside := filepath.Join(t.TempDir(), "secret")
	write(t, outside, "secret\n")
	if err := os.Symlink(outside, filepath.Join(v.Worktree, "link")); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{outside, "../x", "file.txt"} { // not a change
		if _, err := f.sessions.FileDiff(v.ID, path); !errors.Is(err, core.ErrFileChanged) {
			t.Errorf("FileDiff(%q) = %v", path, err)
		}
	}
	d := f.diff(t, v.ID, "link")
	if strings.Contains(d.Text, "+secret\n") {
		t.Errorf("the link's target leaked: %q", d.Text)
	}
	if err := f.sessions.Edit(v.ID, "link", "true"); !errors.Is(err, core.ErrOutsidePath) {
		t.Errorf("edit: %v", err)
	}
	if err := f.sessions.Reject(v.ID, "link", d.Fingerprint); err != nil {
		t.Fatal(err)
	}
	if content, err := os.ReadFile(outside); err != nil || string(content) != "secret\n" {
		t.Errorf("target touched: %q %v", content, err)
	}
	if got := f.backups(t, v.ID)["link.symlink"]; got != outside {
		t.Errorf("backup %q", got)
	}
}

func TestRejectRefusesWhatWouldDestroyWithoutBackup(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	file := filepath.Join(v.Worktree, "file.txt")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(file, "inside.txt"), "keep me\n")
	d := f.diff(t, v.ID, "file.txt")
	if err := f.sessions.Reject(v.ID, "file.txt", d.Fingerprint); !errors.Is(err, core.ErrUnsupported) {
		t.Fatalf("got %v, want unsupported_file", err)
	}
	if _, err := os.Stat(filepath.Join(file, "inside.txt")); err != nil {
		t.Error("lost:", err)
	}
}
