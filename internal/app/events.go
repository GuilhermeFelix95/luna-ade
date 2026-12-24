// Package app adapts Luna's services to Wails.
package app

import (
	"encoding/base64"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// Output is a chunk of terminal output; Data is base64 so that a split UTF-8
// sequence survives the trip.
type Output struct {
	SessionID string `json:"sessionId"`
	Seq       uint64 `json:"seq"`
	Data      string `json:"data"`
}

// Status reports a session's new status.
type Status struct {
	SessionID string `json:"sessionId"`
	Status    string `json:"status"`
	ExitCode  int    `json:"exitCode"`
}

func init() {
	application.RegisterEvent[Output]("terminal.output")
	application.RegisterEvent[Status]("session.status")
}

// Events sends service notifications to the UI.
type Events struct{}

// Output implements services.Sink.
func (Events) Output(sessionID string, seq uint64, data []byte) {
	application.Get().Event.Emit("terminal.output",
		Output{sessionID, seq, base64.StdEncoding.EncodeToString(data)})
}

// Status implements services.Sink.
func (Events) Status(sessionID, status string, exitCode int) {
	application.Get().Event.Emit("session.status", Status{sessionID, status, exitCode})
}
