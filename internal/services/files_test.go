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
