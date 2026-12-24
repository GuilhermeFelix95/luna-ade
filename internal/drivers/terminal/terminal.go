// Package terminal runs an agent CLI, unmodified, inside a PTY.
package terminal

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"slices"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/creack/pty"

	"luna/internal/drivers"
)

const (
	killGrace  = 2 * time.Second
	drainGrace = 500 * time.Millisecond
	readSize   = 32 * 1024
)

// Driver starts Path with Args. Arguments are never passed through a shell.
type Driver struct {
	Path string
	Args []string
}

type run struct {
	cmd    *exec.Cmd
	pty    *os.File
	events chan drivers.Event
	exited chan struct{}
	done   atomic.Bool
}

// Start launches the process in cfg.Dir as the leader of a new process group.
func (d Driver) Start(_ context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
	cmd := exec.Command(d.Path, slices.Concat(d.Args, cfg.Args)...)
	cmd.Dir = cfg.Dir
	cmd.Env = cfg.Env
	f, err := pty.StartWithSize(cmd, &pty.Winsize{Cols: cfg.Cols, Rows: cfg.Rows})
	if err != nil {
		return nil, err
	}
	r := &run{cmd: cmd, pty: f, events: make(chan drivers.Event, 64), exited: make(chan struct{})}
	go r.pump()
	return r, nil
}

func (r *run) pump() {
	read := make(chan struct{})
	go func() {
		defer close(read)
		buf := make([]byte, readSize)
		for {
			n, err := r.pty.Read(buf)
			if n > 0 {
				r.events <- drivers.Output{Data: append([]byte(nil), buf[:n]...)}
			}
			if err != nil {
				return
			}
		}
	}()
	err := r.cmd.Wait()
	r.done.Store(true)
	close(r.exited)
	// A child of the agent may still hold the PTY open: end the group, then
	// stop reading if it survives.
	r.signal(syscall.SIGHUP)
	select {
	case <-read:
	case <-time.After(drainGrace):
		r.signal(syscall.SIGKILL)
		_ = r.pty.Close()
		<-read
	}
	_ = r.pty.Close()
	r.events <- drivers.Exit{Code: exitCode(err)}
	close(r.events)
}

func exitCode(err error) int {
	var exit *exec.ExitError
	switch {
	case err == nil:
		return 0
	case errors.As(err, &exit):
		return exit.ExitCode()
	default:
		return -1
	}
}

func (r *run) signal(s syscall.Signal) { _ = syscall.Kill(-r.cmd.Process.Pid, s) }

func (r *run) Events() <-chan drivers.Event { return r.events }

func (r *run) Write(p []byte) error {
	_, err := r.pty.Write(p)
	return err
}

func (r *run) Resize(cols, rows uint16) error {
	return pty.Setsize(r.pty, &pty.Winsize{Cols: cols, Rows: rows})
}

// Stop sends SIGHUP and, if the process ignores it, SIGKILL. It returns once
// the process has been reaped.
func (r *run) Stop() error {
	if r.done.Load() {
		return nil
	}
	r.signal(syscall.SIGHUP)
	select {
	case <-r.exited:
	case <-time.After(killGrace):
		r.signal(syscall.SIGKILL)
		<-r.exited
	}
	return nil
}
