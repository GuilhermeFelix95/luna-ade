package proctree

import (
	"context"
	"os/exec"
	"testing"
	"time"
)

func TestCancellingEndsWhatTheCommandStarted(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", "sleep 60 & wait")
	Contain(cmd)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	var tree Tree
	for end := time.Now().Add(5 * time.Second); len(tree) == 0 && time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		tree = Descendants(cmd.Process.Pid)
	}
	if len(tree) != 1 || !tree[0].alive() {
		t.Fatalf("the child was not found: %+v", tree)
	}
	cancel()
	_ = cmd.Wait()
	for end := time.Now().Add(5 * time.Second); tree[0].alive(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("still running: %+v", tree[0])
		}
	}
}
