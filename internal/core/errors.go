// Package core holds Luna's domain types.
package core

import "errors"

// Error codes are part of the UI contract (specs/api.md).
var (
	ErrUntrusted     = errors.New("untrusted_project")
	ErrAgentNotFound = errors.New("agent_not_found")
	ErrNotRunning    = errors.New("not_running")
)
