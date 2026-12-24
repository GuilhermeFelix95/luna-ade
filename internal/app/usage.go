package app

import (
	"luna/internal/core"
	"luna/internal/services"
)

// Usage is bound to the frontend. It takes a program's id, never a path.
type Usage struct{ paths *services.Paths }

// NewUsage binds the usage queries.
func NewUsage(paths *services.Paths) *Usage { return &Usage{paths} }

// Programs returns the installed CLIs: "claude", "codex", "opencode".
func (u *Usage) Programs() []string { return u.paths.Reporters() }

// Get asks one CLI how much of it was used.
func (u *Usage) Get(program string) (core.Usage, error) { return u.paths.Usage(program) }
