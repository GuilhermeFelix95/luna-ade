package services

import (
	"context"
	"os"
	"time"

	"luna/internal/core"
	"luna/internal/drivers/acp"
	"luna/internal/drivers/usage"
)

const usageTimeout = 30 * time.Second

// Failures of a usage query.
const (
	usageLogin  = "login"
	usageFailed = "failed"
)

// reporters are the CLIs that say how much was used, and how to tell a missing
// login from another failure.
var reporters = []struct {
	program  string
	ask      func(context.Context, usage.Command) (core.Usage, error)
	loggedIn func([]byte, error) bool
	status   []string
}{
	{ProgramClaude, usage.Claude, claudeLoggedIn, []string{"auth", "status"}},
	{ProgramCodex, usage.Codex, succeeded, []string{"login", "status"}},
	{ProgramOpenCode, usage.OpenCode, openCodeLoggedIn, []string{"auth", "list", "--standalone"}},
	{ProgramAntigravity, usage.Antigravity, succeeded, []string{"login", "--status"}},
}

// Reporters returns the installed CLIs that report usage.
func (p *Paths) Reporters() []string {
	found := []string{}
	for _, r := range reporters {
		if _, err := p.Find(r.program); err == nil {
			found = append(found, r.program)
		}
	}
	return found
}

// Usage asks one of them. A failure is part of the answer, shown in its place.
func (p *Paths) Usage(program string) (core.Usage, error) {
	for _, r := range reporters {
		if r.program != program {
			continue
		}
		path, err := p.Find(program)
		if err != nil {
			return core.Usage{}, err
		}
		dir, err := os.MkdirTemp("", "luna-usage-")
		if err != nil {
			return core.Usage{}, err
		}
		defer func() { _ = os.RemoveAll(dir) }()
		env := updateEnv(path)
		switch program {
		case ProgramClaude:
			env = acp.ClaudeEnv(env, path) // the CLI's own login, never a key of Luna's
		case ProgramOpenCode:
			env = append(env, "OPENCODE_DISABLE_PROJECT_CONFIG=1")
		}
		ctx, cancel := context.WithTimeout(context.Background(), usageTimeout)
		defer cancel()
		u, err := r.ask(ctx, usage.Command{Path: path, Env: env, Dir: dir})
		if err != nil {
			u = core.Usage{Error: usageFailed}
			if p.connection(program, r.loggedIn, r.status...) == Disconnected {
				u.Error = usageLogin
			}
		}
		return u, nil
	}
	return core.Usage{}, core.ErrNotFound
}
