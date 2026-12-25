// Package terminal runs an agent CLI, unmodified, inside a PTY.
package terminal

import (
	"context"
	"slices"
	"sync/atomic"
	"time"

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
	pty    *session
	events chan drivers.Event
	exited chan struct{}
	done   atomic.Bool
}

// Start launches the process in cfg.Dir as the leader of a new process group.
func (d Driver) Start(_ context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
	s, err := start(d.Path, slices.Concat(d.Args, cfg.Args), cfg.Dir, cfg.Env, cfg.Cols, cfg.Rows)
	if err != nil {
		return nil, err
	}
	r := &run{pty: s, events: make(chan drivers.Event, 64), exited: make(chan struct{})}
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
	code := r.pty.Wait()
	r.done.Store(true)
	close(r.exited)
	// A child of the agent may still hold the PTY open: end the group, then
	// stop reading if it survives.
	r.pty.Hangup()
	closed := false
	select {
	case <-read:
	case <-time.After(drainGrace):
		r.pty.Kill()
		_ = r.pty.Close()
		closed = true
		<-read
	}
	if !closed {
		_ = r.pty.Close()
	}
	r.events <- drivers.Exit{Code: code}
	close(r.events)
}

func (r *run) Events() <-chan drivers.Event { return r.events }

func (r *run) Write(p []byte) error {
	_, err := r.pty.Write(p)
	return err
}

func (r *run) Resize(cols, rows uint16) error { return r.pty.Resize(cols, rows) }

// Stop hangs up and, if the process ignores it, kills. It returns once the
// process has been reaped.
func (r *run) Stop() error {
	if r.done.Load() {
		return nil
	}
	r.pty.Hangup()
	select {
	case <-r.exited:
	case <-time.After(killGrace):
		r.pty.Kill()
		<-r.exited
	}
	return nil
}
