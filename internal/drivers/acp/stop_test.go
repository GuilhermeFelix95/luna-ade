package acp

import (
	"context"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"testing"
	"time"

	"luna/internal/drivers"
)

// detach does what opencode-cli acp does: it starts a server in a session of
// its own, which outlives the agent's process group and ignores SIGTERM.
func detach(pidFile string) {
	if pidFile == "" { // the server itself
		signal.Ignore(syscall.SIGTERM)
		time.Sleep(time.Minute)
		os.Exit(0)
	}
	cmd := exec.Command(os.Args[0])
	cmd.Env = append(os.Environ(), "LUNA_FAKE_SERVER=1", "LUNA_FAKE_DETACH=")
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		os.Exit(1)
	}
	if err := os.WriteFile(pidFile, []byte(strconv.Itoa(cmd.Process.Pid)), 0o600); err != nil {
		os.Exit(1)
	}
}

func TestStopEndsWhatTheAgentStartedOutsideItsGroup(t *testing.T) {
	pidFile := filepath.Join(t.TempDir(), "pid")
	d := Driver{Path: os.Args[0], Mode: ClaudeMode(false),
		Env: append(os.Environ(), "LUNA_FAKE_AGENT=1", "LUNA_FAKE_DETACH="+pidFile)}
	c, err := d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(pidFile)
	if err != nil {
		t.Fatal(err)
	}
	pid, err := strconv.Atoi(string(data))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Kill(pid, syscall.SIGKILL) })
	group, _ := syscall.Getpgid(pid)
	t.Logf("server %d, group %d", pid, group)

	if err := c.Stop(); err != nil {
		t.Fatal(err)
	}
	for end := time.Now().Add(5 * time.Second); syscall.Kill(pid, 0) == nil; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			stat, _ := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
			t.Fatalf("the server is still running after Stop: %s", stat)
		}
	}
}
