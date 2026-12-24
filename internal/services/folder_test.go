package services

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func read(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// A plain folder, without git, gets a session that edits it in place and can
// undo file by file.
func TestSessionInPlainFolderReviewsAndUndoes(t *testing.T) {
	f := newFixture(t, "true")
	dir := t.TempDir()
	at := func(name string) string { return filepath.Join(dir, name) }
	write(t, at("keep.txt"), "before\n")
	write(t, at("gone.txt"), "here\n")
	write(t, at(".gitignore"), "secret.env\n")
	write(t, at("secret.env"), "x\n")

	p, err := f.projects.Add(dir)
	if err != nil {
		t.Fatal(err)
	}
	folder, err := f.sessions.Inspect(p.ID)
	if err != nil || folder.CanIsolate || !folder.CanUndo {
		t.Fatalf("inspect: %+v %v", folder, err)
	}
	if _, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "x", false, true); !errors.Is(err, core.ErrNoCommits) {
		t.Fatalf("isolate without git: %v", err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "x", false, false)
	if err != nil {
		t.Fatal(err)
	}
	resolved, _ := filepath.EvalSymlinks(dir)
	if v.Worktree != resolved || v.Branch != "" {
		t.Fatalf("session: %+v", v)
	}
	if files, err := f.sessions.Files(v.ID); err != nil || len(files) != 0 {
		t.Fatalf("untouched folder: %+v %v", files, err)
	}

	write(t, at("keep.txt"), "after\n")
	write(t, at("new [1].txt"), "new\n")
	write(t, at("secret.env"), "changed\n")
	if err := os.Remove(at("gone.txt")); err != nil {
		t.Fatal(err)
	}
	status := func() map[string]string {
		files, err := f.sessions.Files(v.ID)
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]string{}
		for _, file := range files {
			out[file.Path] = file.Status
		}
		return out
	}
	if got := status(); len(got) != 3 || got["keep.txt"] != "M" || got["new [1].txt"] != "A" || got["gone.txt"] != "D" {
		t.Fatalf("changes: %v", got)
	}

	decide := func(name string, act func(id, file, print string) error) {
		diff, err := f.sessions.FileDiff(v.ID, name)
		if err != nil || diff.Text == "" {
			t.Fatalf("diff %s: %q %v", name, diff.Text, err)
		}
		if err := act(v.ID, name, diff.Fingerprint); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}
	decide("keep.txt", f.sessions.Accept)
	decide("new [1].txt", f.sessions.Reject)
	decide("gone.txt", f.sessions.Reject)
	if got := status(); len(got) != 0 {
		t.Fatalf("left: %v", got)
	}
	if _, err := os.Stat(at("new [1].txt")); !os.IsNotExist(err) || read(t, at("gone.txt")) != "here\n" {
		t.Fatal("reject did not undo")
	}
	// What was accepted is now the state to undo to.
	write(t, at("keep.txt"), "later\n")
	decide("keep.txt", f.sessions.Reject)
	if got := read(t, at("keep.txt")); got != "after\n" {
		t.Fatalf("undo after accept: %q", got)
	}

	if _, err := f.sessions.Publication(v.ID); !errors.Is(err, core.ErrNotIsolated) {
		t.Fatalf("publication: %v", err)
	}
	if _, err := os.Stat(at(".git")); !os.IsNotExist(err) {
		t.Fatal("Luna wrote a repository in the folder")
	}
	if err := f.sessions.Delete(v.ID); err != nil {
		t.Fatal(err)
	}
	if read(t, at("keep.txt")) != "after\n" {
		t.Fatal("delete touched the folder")
	}
}

func TestSnapshotTooBigLeavesSessionWithoutUndo(t *testing.T) {
	f := newFixture(t, "true")
	dir := t.TempDir()
	big := filepath.Join(dir, "big")
	write(t, big, "")
	if err := os.Truncate(big, snapshotBytes+1); err != nil {
		t.Fatal(err)
	}
	p, err := f.projects.Add(dir)
	if err != nil {
		t.Fatal(err)
	}
	if folder, err := f.sessions.Inspect(p.ID); err != nil || folder.CanUndo {
		t.Fatalf("inspect: %+v %v", folder, err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "x", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.sessions.Files(v.ID); !errors.Is(err, core.ErrNoUndo) {
		t.Fatalf("files: %v", err)
	}
}
