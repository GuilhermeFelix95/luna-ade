package services

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers/terminal"
)

type recorder struct {
	mu   sync.Mutex
	out  strings.Builder
	code chan int
}

func (r *recorder) Output(_ string, data []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.out.Write(data)
}
func (r *recorder) Exit(_ string, code int) { r.code <- code }
func (r *recorder) text() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.out.String()
}

func newService(script string) (*Terminal, *recorder) {
	rec := &recorder{code: make(chan int, 4)}
	return NewTerminal(terminal.Driver{Path: "/bin/sh", Args: []string{"-c", script}}, rec), rec
}

func waitFor(t *testing.T, rec *recorder, want string) {
	t.Helper()
	for end := time.Now().Add(3 * time.Second); !strings.Contains(rec.text(), want); {
		if time.Now().After(end) {
			t.Fatalf("output %q does not contain %q", rec.text(), want)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func exitOf(t *testing.T, rec *recorder) int {
	t.Helper()
	select {
	case code := <-rec.code:
		return code
	case <-time.After(5 * time.Second):
		t.Fatal("process did not exit")
		return 0
	}
}

func TestStartRequiresTrust(t *testing.T) {
	svc, _ := newService("true")
	svc.Trust() // no folder yet: must not count
	svc.SetDir(t.TempDir())
	if err := svc.Start(context.Background(), "1", 80, 24); !errors.Is(err, core.ErrUntrusted) {
		t.Fatalf("got %v, want untrusted_project", err)
	}
	svc.Trust()
	svc.SetDir(t.TempDir())
	if err := svc.Start(context.Background(), "2", 80, 24); !errors.Is(err, core.ErrUntrusted) {
		t.Fatalf("new folder inherited trust: %v", err)
	}
}

func TestRunsInFolderWithInputResizeAndExitCode(t *testing.T) {
	svc, rec := newService("pwd; read line; stty size; echo got:$line; exit 7")
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	svc.SetDir(dir)
	svc.Trust()
	if err := svc.Start(context.Background(), "1", 80, 24); err != nil {
		t.Fatal(err)
	}
	waitFor(t, rec, dir)
	if err := svc.Resize(100, 30); err != nil {
		t.Fatal(err)
	}
	if err := svc.Write("olá\r"); err != nil {
		t.Fatal(err)
	}
	if code := exitOf(t, rec); code != 7 {
		t.Fatalf("exit code %d, want 7", code)
	}
	for _, want := range []string{"30 100", "got:olá"} {
		if !strings.Contains(rec.text(), want) {
			t.Errorf("output %q does not contain %q", rec.text(), want)
		}
	}
}

func TestStopKillsProcessGroup(t *testing.T) {
	// Parent and child both ignore SIGHUP, so only SIGKILL on the group works.
	svc, rec := newService("trap '' HUP; sleep 60 & echo child:$!; wait")
	svc.SetDir(t.TempDir())
	svc.Trust()
	if err := svc.Start(context.Background(), "1", 80, 24); err != nil {
		t.Fatal(err)
	}
	waitFor(t, rec, "child:")
	waitFor(t, rec, "\n")
	fields := strings.SplitN(rec.text(), "child:", 2)
	pid, err := strconv.Atoi(strings.TrimSpace(fields[1]))
	if err != nil {
		t.Fatal(err)
	}
	svc.Stop()
	exitOf(t, rec)
	for end := time.Now().Add(3 * time.Second); alive(pid); {
		if time.Now().After(end) {
			t.Fatalf("child %d survived Stop", pid)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// alive treats a zombie as dead: it only waits to be reaped.
func alive(pid int) bool {
	if syscall.Kill(pid, 0) != nil {
		return false
	}
	stat, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	return err == nil && !strings.Contains(string(stat), ") Z ")
}
