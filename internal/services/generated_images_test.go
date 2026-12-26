package services

import (
	"luna/internal/core"
	"os"
	"path/filepath"
	"testing"
)

func TestGeneratedPictures(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.ImageDir = t.TempDir()
	v := f.conversation(t)
	home := t.TempDir()
	t.Setenv("CODEX_HOME", home)
	dir := filepath.Join(home, "generated_images")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	generated := filepath.Join(dir, "foto.png")
	outside := filepath.Join(home, "secret.png")
	for _, path := range []string{generated, outside, filepath.Join(v.Worktree, "meu logo.png")} {
		if err := os.WriteFile(path, []byte("\x89PNG\r\n\x1a\ntext"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(outside, filepath.Join(v.Worktree, "escape.png")); err != nil {
		t.Fatal(err)
	}
	item := core.Item{Seq: 9, Text: "Aqui ![Logo](meu%20logo.png) e `" + generated + "` " + generated + " " + outside + " escape.png ![externo](https://example.org/a.png)"}
	f.sessions.capturePictures(v.ID, &item)
	if len(item.Images) != 2 {
		t.Fatalf("saved %v", item.Images)
	}
	for _, name := range item.Images {
		if _, ok := ReadImage(f.sessions.ImageDir, name); !ok {
			t.Fatal(name)
		}
	}
}
