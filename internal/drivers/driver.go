// Package drivers defines how Luna talks to external agent processes.
package drivers

import "context"

// StartConfig describes one agent process.
type StartConfig struct {
	Dir        string
	Env        []string
	Cols, Rows uint16
}

// Event is either Output or Exit.
type Event interface{ event() }

// Output carries raw terminal bytes.
type Output struct{ Data []byte }

// Exit is the last event of a run.
type Exit struct{ Code int }

func (Output) event() {}
func (Exit) event()   {}

// Terminal is a running process attached to a PTY.
type Terminal interface {
	// Events is closed after Exit. The caller must drain it.
	Events() <-chan Event
	Write(p []byte) error
	Resize(cols, rows uint16) error
	// Stop ends the whole process group.
	Stop() error
}

// Driver starts processes of one agent.
type Driver interface {
	Start(ctx context.Context, cfg StartConfig) (Terminal, error)
}
