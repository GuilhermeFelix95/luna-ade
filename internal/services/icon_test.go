package services

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
)

func TestProjectIconStaysInTheFolder(t *testing.T) {
	dir, outside := t.TempDir(), t.TempDir()
	write := func(path, data string) {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if got := projectIcon(dir); got != "" {
		t.Fatal(got)
	}
	// A link out of the folder, a pipe and a huge file are all passed over.
	write(filepath.Join(outside, "secret"), "secret")
	if err := os.Symlink(filepath.Join(outside, "secret"), filepath.Join(dir, "favicon.svg")); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Mkfifo(filepath.Join(dir, "favicon.png"), 0o600); err != nil {
		t.Fatal(err)
	}
	write(filepath.Join(dir, "favicon.ico"), strings.Repeat("x", maxIcon+1))
	if got := projectIcon(dir); got != "" {
		t.Fatal(got)
	}
	write(filepath.Join(dir, "logo.svg"), "<svg/>")
	write(filepath.Join(dir, "public", "icon.png"), "png")
	got := projectIcon(dir)
	t.Log(got)
	if got != "data:image/png;base64,cG5n" {
		t.Fatal("icon.png comes before logo.svg: ", got)
	}
	if projectIcon(filepath.Join(dir, "gone")) != "" {
		t.Fatal("a missing folder has no icon")
	}
}
