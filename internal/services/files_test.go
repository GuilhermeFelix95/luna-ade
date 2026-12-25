package services

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
)

func TestTheFilesTabStaysInsideTheSessionFolder(t *testing.T) {
	f := newFixture(t, "true")
	outside := filepath.Join(t.TempDir(), "secret.txt")
	write(t, outside, "secret")
	write(t, filepath.Join(f.repo, ".gitignore"), "build/\n")
	write(t, filepath.Join(f.repo, "build", "out.txt"), "x")
	write(t, filepath.Join(f.repo, "docs", "plano.md"), "# Plano\n")
	write(t, filepath.Join(f.repo, "data.bin"), "a\x00b")
	write(t, filepath.Join(f.repo, "logo.png"), "\x89PNG\r\n\x1a\n")
	if err := os.Symlink(outside, filepath.Join(f.repo, "link.txt")); err != nil {
		t.Fatal(err)
	}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "files", false, false)
	if err != nil {
		t.Fatal(err)
	}

	list := func(dir string, all bool) string {
		entries, err := f.sessions.Browse(v.ID, dir, all)
		if err != nil {
			t.Fatal(err)
		}
		var names []string
		for _, e := range entries {
			names = append(names, e.Path)
		}
		return strings.Join(names, " ")
	}
	if got := list("", false); got != "docs .gitignore data.bin file.txt link.txt logo.png" {
		t.Fatalf("tree: %s", got)
	}
	if got := list("", true); !strings.HasPrefix(got, ".git build docs") {
		t.Fatalf("with ignored: %s", got)
	}
	if got := list("docs", false); got != "docs/plano.md" {
		t.Fatalf("subfolder: %s", got)
	}

	for file, kind := range map[string]string{"docs/plano.md": "text", "data.bin": "binary", "logo.png": "image", "no.md": "gone"} {
		got, err := f.sessions.ReadFile(v.ID, file)
		if err != nil || got.Kind != kind {
			t.Fatalf("%s: %q, %v", file, got.Kind, err)
		}
	}
	for _, file := range []string{"link.txt", "../secret.txt", outside} {
		if got, err := f.sessions.ReadFile(v.ID, file); !errors.Is(err, core.ErrOutsidePath) {
			t.Fatalf("%s was read: %+v, %v", file, got, err)
		}
	}
	if _, err := f.sessions.Browse(v.ID, "..", false); !errors.Is(err, core.ErrOutsidePath) {
		t.Fatalf("listed the parent: %v", err)
	}

	absolute := filepath.Join(f.repo, "docs", "plano.md")
	found, err := f.sessions.Existing(v.ID, []string{"./docs/plano.md", absolute, "docs", "no.md", "link.txt", outside})
	if err != nil || len(found) != 2 || found[absolute] != "docs/plano.md" {
		t.Fatalf("existing: %v, %v", found, err)
	}
}

func TestSavingNeverOverwritesAChangeOrLeavesTheFolder(t *testing.T) {
	f := newFixture(t, "true")
	outside := filepath.Join(t.TempDir(), "secret.txt")
	write(t, outside, "secret")
	script := filepath.Join(f.repo, "run.sh")
	write(t, script, "one\r\n")
	if err := os.Chmod(script, 0o750); err != nil {
		t.Fatal(err)
	}
	for name, target := range map[string]string{"out.txt": outside, "in.txt": "file.txt"} {
		if err := os.Symlink(target, filepath.Join(f.repo, name)); err != nil {
			t.Fatal(err)
		}
	}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, "save", false, false)
	if err != nil {
		t.Fatal(err)
	}
	read := func(file string) FileContent {
		c, err := f.sessions.ReadFile(v.ID, file)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	disk := func(path string) string {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}

	first := read("run.sh")
	print, err := f.sessions.SaveFile(v.ID, "run.sh", "two\r\n", first.Print)
	info, _ := os.Stat(script)
	if err != nil || disk(script) != "two\r\n" || info.Mode().Perm() != 0o750 || print != read("run.sh").Print {
		t.Fatalf("save: %v %q %v", err, disk(script), info.Mode())
	}
	if _, err := f.sessions.SaveFile(v.ID, "run.sh", "mine", first.Print); !errors.Is(err, core.ErrFileChanged) || disk(script) != "two\r\n" {
		t.Fatalf("overwrote a change: %v", err)
	}
	// A file that was deleted is made again.
	if err := os.Remove(script); err != nil {
		t.Fatal(err)
	}
	if _, err := f.sessions.SaveFile(v.ID, "run.sh", "again", print); !errors.Is(err, core.ErrFileChanged) {
		t.Fatalf("print of a gone file: %v", err)
	}
	if _, err := f.sessions.SaveFile(v.ID, "run.sh", "again", ""); err != nil || disk(script) != "again" {
		t.Fatalf("recreate: %v", err)
	}
	// A link inside the folder stays a link.
	if _, err := f.sessions.SaveFile(v.ID, "in.txt", "linked", read("in.txt").Print); err != nil {
		t.Fatal(err)
	}
	if target, err := os.Readlink(filepath.Join(f.repo, "in.txt")); err != nil || target != "file.txt" || disk(filepath.Join(f.repo, "file.txt")) != "linked" {
		t.Fatalf("link: %q, %v", target, err)
	}
	for _, file := range []string{"out.txt", "../secret.txt", outside} {
		if _, err := f.sessions.SaveFile(v.ID, file, "x", ""); !errors.Is(err, core.ErrOutsidePath) {
			t.Fatalf("%s: %v", file, err)
		}
	}
	if disk(outside) != "secret" {
		t.Fatal("wrote outside the folder")
	}
	if err := os.Chmod(script, 0o400); err != nil {
		t.Fatal(err)
	}
	if _, err := f.sessions.SaveFile(v.ID, "run.sh", "no", read("run.sh").Print); !errors.Is(err, core.ErrNoPermission) {
		t.Fatalf("read-only: %v", err)
	}
	if left, _ := filepath.Glob(filepath.Join(f.repo, ".luna-*")); len(left) != 0 {
		t.Fatalf("temporary files left: %v", left)
	}
}

func TestAProjectWithNoSessionShowsItsFiles(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	got, err := f.sessions.ReadFile(p.ID, "file.txt")
	if err != nil || got.Kind != "text" {
		t.Fatalf("read: %q, %v", got.Kind, err)
	}
	if _, err := f.sessions.ReadFile(p.ID, "../x"); !errors.Is(err, core.ErrOutsidePath) {
		t.Fatalf("outside: %v", err)
	}
	if _, err := f.sessions.Browse("nothing", "", false); !errors.Is(err, core.ErrNotFound) {
		t.Fatalf("unknown id: %v", err)
	}
}
