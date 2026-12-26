package services

import (
	"path/filepath"
	"testing"
)

// The changes card shows the lines each file gained and lost.
func TestFilesCountsAddedAndRemovedLines(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	write(t, filepath.Join(v.Worktree, "file.txt"), "one\ntwo\n")   // was "original\n"
	write(t, filepath.Join(v.Worktree, "dir/[n] é.txt"), "a\nb\nc") // new, no final newline
	write(t, filepath.Join(v.Worktree, "bin.dat"), "\x00\x01\n")

	files, err := f.sessions.Files(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string][2]int{"file.txt": {2, 1}, "dir/[n] é.txt": {3, 0}, "bin.dat": {0, 0}}
	if len(files) != len(want) {
		t.Fatalf("got %+v", files)
	}
	for _, file := range files {
		t.Logf("%+v", file)
		if got := [2]int{file.Added, file.Removed}; got != want[file.Path] {
			t.Errorf("%s: got %v, want %v", file.Path, got, want[file.Path])
		}
	}
}
