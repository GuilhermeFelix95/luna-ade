package services

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"luna/internal/core"
)

func TestOrganisingNeverOverwritesErasesOrTouchesGit(t *testing.T) {
	f := newFixture(t, "true")
	outside, bin := t.TempDir(), t.TempDir()
	write(t, filepath.Join(outside, "keep.txt"), "keep")
	write(t, filepath.Join(f.repo, ".gitignore"), "build/\n")
	write(t, filepath.Join(f.repo, "build", "x"), "x")
	for name, target := range map[string]string{"away": outside, "hooks": ".git", "link.txt": filepath.Join(outside, "keep.txt")} {
		if err := os.Symlink(target, filepath.Join(f.repo, name)); err != nil {
			t.Fatal(err)
		}
	}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "organise", false, false)
	if err != nil {
		t.Fatal(err)
	}
	s := f.sessions
	there := func(file string) bool {
		_, err := os.Lstat(filepath.Join(f.repo, file))
		return err == nil
	}

	if err := errors.Join(s.NewEntry(v.ID, "docs", true), s.NewEntry(v.ID, "docs/a.md", false), s.Move(v.ID, "docs/a.md", "docs/b.md")); err != nil || !there("docs/b.md") {
		t.Fatalf("create and rename: %v", err)
	}
	for name, got := range map[string]struct{ err, want error }{
		"create over":   {s.NewEntry(v.ID, "file.txt", false), core.ErrExists},
		"move over":     {s.Move(v.ID, "docs/b.md", "file.txt"), core.ErrExists},
		"into itself":   {s.Move(v.ID, "docs", "docs/docs"), core.ErrBadName},
		"git":           {s.Trash(v.ID, ".git"), core.ErrProtected},
		"inside git":    {s.NewEntry(v.ID, ".git/x", false), core.ErrProtected},
		"git by link":   {s.NewEntry(v.ID, "hooks/x", false), core.ErrProtected},
		"parent":        {s.Move(v.ID, "file.txt", "../file.txt"), core.ErrOutsidePath},
		"out by link":   {s.NewEntry(v.ID, "away/x", false), core.ErrOutsidePath},
		"trash by link": {s.Trash(v.ID, "away/keep.txt"), core.ErrOutsidePath},
		"the folder":    {s.Trash(v.ID, "."), core.ErrOutsidePath},
	} {
		if !errors.Is(got.err, got.want) {
			t.Errorf("%s: %v", name, got.err)
		}
	}

	folders, err := s.Folders(v.ID)
	if err != nil || !slices.Equal(folders, []string{"docs"}) {
		t.Fatalf("folders: %v, %v", folders, err)
	}

	before := trashCommand
	t.Cleanup(func() { trashCommand = before })
	trashCommand = []string{"false"}
	if err := s.Trash(v.ID, "docs"); !errors.Is(err, core.ErrNoTrash) || !there("docs/b.md") {
		t.Fatalf("without a trash: %v", err)
	}
	script := filepath.Join(bin, "trash")
	write(t, script, "#!/bin/sh\nmv \"$1\" '"+bin+"'/\n")
	if err := os.Chmod(script, 0o700); err != nil {
		t.Fatal(err)
	}
	trashCommand = []string{script}
	// A link goes to the trash as a link: what it points to stays.
	if err := errors.Join(s.Trash(v.ID, "docs"), s.Trash(v.ID, "link.txt")); err != nil || there("docs") || there("link.txt") {
		t.Fatalf("trash: %v", err)
	}
	if _, err := os.Stat(filepath.Join(outside, "keep.txt")); err != nil {
		t.Fatal("the target of the link was touched")
	}
}
