package agent

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWorkspaceProtectsOutsideFiles(t *testing.T) {
	dir := t.TempDir()
	outside := filepath.Join(t.TempDir(), "secret")
	if err := os.WriteFile(outside, []byte("secret"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, "link")); err != nil {
		t.Skip(err)
	}
	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	input := json.RawMessage(`{"path":"link","content":"modified"}`)
	if _, err := w.write(context.Background(), input); err == nil {
		t.Fatal("outside symlink accepted")
	}
	data, err := os.ReadFile(outside)
	if err != nil || string(data) != "secret" {
		t.Fatalf("outside changed: %q %v", data, err)
	}
}

func TestWorkspaceListAndSearch(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "one.txt"), []byte("hello\nneedle here\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, ".git"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".git", "hidden"), []byte("needle"), 0600); err != nil {
		t.Fatal(err)
	}
	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	got, err := w.search(context.Background(), json.RawMessage(`{"query":"needle"}`))
	if err != nil || !strings.Contains(got, "one.txt:2") || strings.Contains(got, ".git") {
		t.Fatalf("search %q %v", got, err)
	}
}

func TestEditRequiresExactUniqueMatch(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a.txt")
	if err := os.WriteFile(path, []byte("old old"), 0600); err != nil {
		t.Fatal(err)
	}
	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	tool := w.Tools()
	found := false
	for _, item := range tool {
		if item.Name == "edit_file" {
			found = true
			if !item.RequiresApproval {
				t.Fatal("edit requires approval")
			}
			_, err = item.Run(context.Background(), json.RawMessage(`{"path":"a.txt","old_text":"old","new_text":"new"}`))
			if err == nil {
				t.Fatal("ambiguous replacement accepted")
			}
		}
	}
	if !found {
		t.Fatal("missing edit tool")
	}
	data, _ := os.ReadFile(path)
	if string(data) != "old old" {
		t.Fatalf("file changed: %s", data)
	}
}
