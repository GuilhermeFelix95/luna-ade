package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestWorkspaceListEmptyAndSorted(t *testing.T) {
	dir := t.TempDir()
	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()

	// Empty directory must not return io.EOF.
	out, err := w.list(context.Background(), json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("empty dir error: %v", err)
	}
	if out != "" {
		t.Fatalf("empty dir output = %q, want empty", out)
	}

	// Entries are returned sorted.
	for _, name := range []string{"z.txt", "a.txt", "m.txt"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	out, err = w.list(context.Background(), json.RawMessage(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	if want := "a.txt\nm.txt\nz.txt\n"; out != want {
		t.Fatalf("sorted list = %q, want %q", out, want)
	}
}

func TestCommandBackgroundDoesNotHangOrOrphan(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("unix shell background test")
	}
	dir := t.TempDir()
	pidFile := filepath.Join(dir, "child.pid")
	cmdJSON, _ := json.Marshal(map[string]string{
		"command": fmt.Sprintf("sleep 20 & echo $! > %q; echo ok", pidFile),
	})
	start := time.Now()
	out, err := CommandToolWithTimeout(dir, 5*time.Second).Run(context.Background(), cmdJSON)
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("command failed: %v (out=%q)", err, out)
	}
	if elapsed > 2*time.Second {
		t.Fatalf("command hung for %v waiting on background child", elapsed)
	}
	if !strings.Contains(out, "ok") {
		t.Fatalf("output = %q, want ok", out)
	}
	raw, err := os.ReadFile(pidFile)
	if err != nil {
		t.Fatal(err)
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil {
		t.Fatal(err)
	}
	// Give the OS a brief moment to reap the killed child.
	time.Sleep(50 * time.Millisecond)
	if err := syscall.Kill(pid, 0); err == nil {
		_ = syscall.Kill(pid, syscall.SIGKILL)
		t.Fatalf("background child pid %d survived after command finished", pid)
	}
}

func TestSearchRespectsGitignoreAndWarnsOnTruncation(t *testing.T) {
	dir := t.TempDir()
	sh := func(args ...string) {
		c := exec.Command("git", args...)
		c.Dir = dir
		if out, err := c.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	sh("init", "-q")
	if err := os.WriteFile(filepath.Join(dir, ".gitignore"), []byte("ignored_dir/\nsecret.txt\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "ignored_dir"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "ignored_dir", "a.txt"), []byte("needle\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "secret.txt"), []byte("needle\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "kept.txt"), []byte("needle\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()

	out, err := w.search(context.Background(), json.RawMessage(`{"query":"needle"}`))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(out, "ignored_dir") || strings.Contains(out, "secret.txt") {
		t.Fatalf("search leaked gitignored files: %q", out)
	}
	if !strings.Contains(out, "kept.txt:1: needle") {
		t.Fatalf("search missed kept.txt: %q", out)
	}

	// Verify truncation warning when 200 matches are hit.
	var many strings.Builder
	for i := 0; i < 250; i++ {
		many.WriteString("hit_token\n")
	}
	if err := os.WriteFile(filepath.Join(dir, "many.txt"), []byte(many.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	out, err = w.search(context.Background(), json.RawMessage(`{"query":"hit_token"}`))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out, "resultados truncados") {
		t.Fatalf("expected truncation warning, got tail: %q", out[max(0, len(out)-100):])
	}
}
