// Package services holds Luna's use cases. It does not depend on the UI.
package services

import (
	"context"
	"os"
	"sync"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// flushEvery keeps the UI at about 60 output events per second.
const (
	flushEvery = 16 * time.Millisecond
	maxChunk   = 256 * 1024
)

// Sink receives the output and the end of a run.
type Sink interface {
	Output(runID string, data []byte)
	Exit(runID string, code int)
}

// Terminal runs one agent terminal in a folder the user picked and trusted.
type Terminal struct {
	driver drivers.Driver
	sink   Sink

	mu      sync.Mutex
	dir     string
	trusted bool
	run     drivers.Terminal
}

// NewTerminal returns a service with no folder selected.
func NewTerminal(driver drivers.Driver, sink Sink) *Terminal {
	return &Terminal{driver: driver, sink: sink}
}

// SetDir selects the folder. A new folder is never trusted.
func (t *Terminal) SetDir(dir string) {
	t.Stop()
	t.mu.Lock()
	defer t.mu.Unlock()
	t.dir, t.trusted = dir, false
}

// Trust marks the selected folder as trusted by the user.
func (t *Terminal) Trust() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.trusted = t.dir != ""
}

// Start launches the agent, replacing any previous run.
func (t *Terminal) Start(ctx context.Context, runID string, cols, rows uint16) error {
	t.Stop()
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.trusted {
		return core.ErrUntrusted
	}
	run, err := t.driver.Start(ctx, drivers.StartConfig{
		Dir:  t.dir,
		Env:  append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor"),
		Cols: cols,
		Rows: rows,
	})
	if err != nil {
		return err
	}
	t.run = run
	go t.forward(runID, run.Events())
	return nil
}

// forward batches output so a chatty process cannot flood the UI.
func (t *Terminal) forward(runID string, events <-chan drivers.Event) {
	var pending []byte
	var tick <-chan time.Time
	flush := func() {
		if len(pending) > 0 {
			t.sink.Output(runID, pending)
		}
		pending, tick = nil, nil
	}
	for {
		select {
		case ev, ok := <-events:
			if !ok {
				flush()
				return
			}
			switch e := ev.(type) {
			case drivers.Output:
				pending = append(pending, e.Data...)
				if len(pending) >= maxChunk {
					flush()
				} else if tick == nil {
					tick = time.After(flushEvery)
				}
			case drivers.Exit:
				flush()
				t.sink.Exit(runID, e.Code)
			}
		case <-tick:
			flush()
		}
	}
}

func (t *Terminal) current() (drivers.Terminal, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.run == nil {
		return nil, core.ErrNotRunning
	}
	return t.run, nil
}

// Write sends keyboard input to the process.
func (t *Terminal) Write(data string) error {
	run, err := t.current()
	if err != nil {
		return err
	}
	return run.Write([]byte(data))
}

// Resize tells the process the new terminal size.
func (t *Terminal) Resize(cols, rows uint16) error {
	run, err := t.current()
	if err != nil {
		return err
	}
	return run.Resize(cols, rows)
}

// Stop ends the current run, if any.
func (t *Terminal) Stop() {
	t.mu.Lock()
	run := t.run
	t.run = nil
	t.mu.Unlock()
	if run != nil {
		_ = run.Stop()
	}
}
