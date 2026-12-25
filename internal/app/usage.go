package app

import (
	"context"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/services"
)

// Usage is bound to the frontend. It takes a program's id, never a path.
type Usage struct {
	paths     *services.Paths
	providers *agent.Providers
}

// NewUsage binds the usage queries.
func NewUsage(paths *services.Paths, providers *agent.Providers) *Usage {
	return &Usage{paths, providers}
}

// Programs returns the installed CLIs, "claude", "codex" and "opencode" among
// them, and the API profiles whose provider reports limits, as "api:<id>".
func (u *Usage) Programs() []string {
	return append(u.paths.Reporters(), u.providers.QuotaPrograms()...)
}

// Get asks one program how much of it was used.
func (u *Usage) Get(program string) (core.Usage, error) {
	if report, ok, err := u.providers.Quota(context.Background(), program); ok {
		return report, err
	}
	return u.paths.Usage(program)
}
