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
	cmd := exec.CommandContext(ctx, "cmd.exe", "/c", "ping -n 60 127.0.0.1")
	Contain(cmd)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	var tree Tree
	for end := time.Now().Add(10 * time.Second); len(tree) == 0 && time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		tree = Descendants(cmd.Process.Pid)
	}
	if len(tree) == 0 {
		t.Fatal("the child was not found")
	}
	cancel()
	_ = cmd.Wait()
	for _, p := range tree {
		for end := time.Now().Add(5 * time.Second); p.alive(); time.Sleep(50 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("still running: %+v", p)
			}
		}
	}
}
