package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"

	"luna/internal/proctree"
)

const maxCommandOutput = 128 * 1024

// CommandTool runs an approved command as the current OS user, with the default
// limit of five minutes. Its workspace is a working directory, not a sandbox:
// commands can access the whole account.
func CommandTool(dir string) Tool { return CommandToolWithTimeout(dir, 5*time.Minute) }

// CommandToolWithTimeout is CommandTool with a caller-chosen limit. The
// evaluation binary uses it to run with the limits it reports.
func CommandToolWithTimeout(dir string, timeout time.Duration) Tool {
	return Tool{Name: "run_command", Description: "Run a shell command in the workspace; commands can access files outside it.", Schema: json.RawMessage(`{"type":"object","properties":{"command":{"type":"string"}},"required":["command"],"additionalProperties":false}`), RequiresApproval: true, Run: func(ctx context.Context, input json.RawMessage) (string, error) {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		var args struct {
			Command string `json:"command"`
		}
		if err := json.Unmarshal(input, &args); err != nil || args.Command == "" || len(args.Command) > 32768 {
			return "", errors.New("command required")
		}
		ctx, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()
		shell := "/bin/sh"
		argv := []string{"-c", args.Command}
		if runtime.GOOS == "windows" {
			shell = "powershell.exe"
			argv = []string{"-NoProfile", "-NonInteractive", "-Command", args.Command}
		}
		pr, pw, err := os.Pipe()
		if err != nil {
			return "", err
		}
		cmd := exec.Command(shell, argv...)
		cmd.Dir = dir
		cmd.Env = os.Environ()
		out := &boundedOutput{}
		cmd.Stdout = pw
		cmd.Stderr = pw
		proctree.Lead(cmd)
		if err := cmd.Start(); err != nil {
			_ = pr.Close()
			_ = pw.Close()
			return "", err
		}
		_ = pw.Close()
		copyDone := make(chan struct{})
		go func() {
			_, _ = io.Copy(out, pr)
			close(copyDone)
		}()
		group := proctree.Join(cmd.Process)
		defer group.Close()
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		finish := func() {
			// Kill any lingering background children so none stay orphaned and
			// the pipe write end closes promptly.
			group.Kill()
			select {
			case <-copyDone:
			case <-time.After(500 * time.Millisecond):
				_ = pr.Close()
				<-copyDone
			}
			_ = pr.Close()
		}
		select {
		case err := <-done:
			finish()
			if err != nil {
				return out.String(), fmt.Errorf("command failed: %w", err)
			}
			return out.String(), nil
		case <-ctx.Done():
			group.Kill()
			<-done
			finish()
			return out.String(), ctx.Err()
		}
	}}
}

// boundedOutput keeps the start and the end: errors usually come last.
type boundedOutput struct {
	mu         sync.Mutex
	head, tail []byte
	omitted    int
}

func (b *boundedOutput) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	n, half := len(p), maxCommandOutput/2
	if room := half - len(b.head); room > 0 {
		take := min(room, len(p))
		b.head = append(b.head, p[:take]...)
		p = p[take:]
	}
	b.tail = append(b.tail, p...)
	if extra := len(b.tail) - half; extra > 0 {
		b.omitted += extra
		b.tail = b.tail[:copy(b.tail, b.tail[extra:])]
	}
	return n, nil
}

func (b *boundedOutput) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := string(b.head)
	if b.omitted > 0 {
		out += fmt.Sprintf("\n… %d bytes omitidos …\n", b.omitted)
	}
	return strings.ToValidUTF8(out+string(b.tail), "")
}
