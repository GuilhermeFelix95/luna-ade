//go:build linux

package proctree

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
	"testing"
	"time"
)

// The command hangs after starting a server in a session of its own, as
// "opencode-cli auth list" does.
func TestCancellingEndsWhatRunsOutsideTheGroup(t *testing.T) {
	file := filepath.Join(t.TempDir(), "pid")
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", `setsid sleep 60 >/dev/null 2>&1 & echo $! > "$1"; wait`, "sh", file)
	Contain(cmd)
	_ = cmd.Run()

	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	pid, err := strconv.Atoi(string(data[:len(data)-1]))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Kill(pid, syscall.SIGKILL) })
	for end := time.Now().Add(3 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		_, state, _, ok := stat(pid)
		if !ok || state == "Z" {
			return
		}
		if time.Now().After(end) {
			t.Fatalf("server %d is still running (%s)", pid, state)
		}
	}
}
