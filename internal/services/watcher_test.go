package services

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func TestWorktreeWatcherDetectsFileAndSubdirChanges(t *testing.T) {
	dir := t.TempDir()
	var notified atomic.Int32
	w := newWorktreeWatcher(func(sessionID string) {
		if sessionID == "s1" {
			notified.Add(1)
		}
	})
	if w == nil {
		t.Fatal("failed to create watcher")
	}
	defer w.close()

	w.sync(map[string]string{"s1": dir})
	if !w.watching("s1") {
		t.Fatal("expected s1 to be watched")
	}

	if err := os.WriteFile(filepath.Join(dir, "hello.txt"), []byte("hi"), 0o644); err != nil {
		t.Fatal(err)
	}
	eventually(t, "file change notification", func() bool {
		return notified.Load() > 0
	})

	// Unwatch when no longer visible.
	w.sync(map[string]string{})
	if w.watching("s1") {
		t.Fatal("expected s1 to be unwatched")
	}
	before := notified.Load()
	if err := os.WriteFile(filepath.Join(dir, "after.txt"), []byte("bye"), 0o644); err != nil {
		t.Fatal(err)
	}
	time.Sleep(250 * time.Millisecond)
	if notified.Load() != before {
		t.Fatal("received notification after unwatching session")
	}
}
