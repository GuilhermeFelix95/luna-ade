package services

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
)

func TestAProjectWithoutCommitsGetsItsFirstOneAndCanBeIsolated(t *testing.T) {
	f := newFixture(t, "true")
	dir := t.TempDir()
	t.Setenv("GIT_AUTHOR_NAME", "Teste")
	t.Setenv("GIT_AUTHOR_EMAIL", "teste@example.test")
	t.Setenv("GIT_COMMITTER_NAME", "Teste")
	t.Setenv("GIT_COMMITTER_EMAIL", "teste@example.test")
	if out, err := exec.Command("git", "init", "-q", dir).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	for name, text := range map[string]string{"index.html": "a", ".env": "K=1", ".gitignore": "fora.txt\n", "fora.txt": "x"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	p, err := f.projects.Add(dir)
	if err != nil {
		t.Fatal(err)
	}

	folder, err := f.sessions.Inspect(p.ID)
	if err != nil || folder.CanIsolate || !folder.NeedsCommit {
		t.Fatal(folder, err)
	}
	preview, err := f.sessions.FirstCommitPreview(p.ID)
	if err != nil || preview.Total != 3 || !slices.Equal(preview.Secrets, []string{".env"}) || slices.Contains(preview.Files, "fora.txt") {
		t.Fatalf("%+v %v", preview, err)
	}
	if err := f.sessions.CreateFirstCommit(p.ID); err != nil {
		t.Fatal(err)
	}
	folder, err = f.sessions.Inspect(p.ID)
	if err != nil || !folder.CanIsolate || folder.NeedsCommit {
		t.Fatal(folder, err)
	}
	// Asked again: nothing to do.
	if err := f.sessions.CreateFirstCommit(p.ID); err != nil {
		t.Fatal(err)
	}
	log, err := exec.Command("git", "-C", dir, "log", "--format=%s").Output()
	if err != nil || string(log) != "primeiro commit\n" {
		t.Fatal(string(log), err)
	}
}
