// Package usage asks each CLI how much of it was used. No prompt is sent, and
// no credential or conversation is read (specs/ui.md, "Uso das CLIs").
package usage

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os/exec"
	"time"

	"luna/internal/proctree"
)

// Command is how a CLI is run.
type Command struct {
	Path string
	Env  []string
	Dir  string // an empty folder: no project settings are loaded
}

var errNoAnswer = errors.New("no answer")

// command ends everything the CLI started with ctx.
func (c Command) command(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, c.Path, args...)
	cmd.Env, cmd.Dir = c.Env, c.Dir
	proctree.Contain(cmd)
	cmd.WaitDelay = time.Second
	return cmd
}

// ask writes one JSON message per line and hands each answer to done until it
// says it has what it wanted. The process is then ended.
func (c Command) ask(ctx context.Context, args []string, requests []any, done func([]byte) (bool, error)) error {
	ctx, cancel := context.WithCancel(ctx)
	cmd := c.command(ctx, args...)
	in, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return err
	}
	if err := cmd.Start(); err != nil {
		cancel()
		return err
	}
	defer func() {
		cancel()
		_ = cmd.Wait()
	}()
	if err := write(in, requests); err != nil {
		return err
	}
	lines := bufio.NewScanner(out)
	lines.Buffer(nil, 4<<20) // the handshake of claude is one long line
	for lines.Scan() {
		if ok, err := done(lines.Bytes()); ok || err != nil {
			return err
		}
	}
	return errNoAnswer
}

func write(w io.Writer, requests []any) error {
	enc := json.NewEncoder(w)
	for _, r := range requests {
		if err := enc.Encode(r); err != nil {
			return err
		}
	}
	return nil
}
