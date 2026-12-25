package app

import (
	"context"
	"os"

	"luna/internal/drivers"
	"luna/internal/drivers/acp"
	"luna/internal/drivers/terminal"
	"luna/internal/services"
)

// CLI runs an unmodified CLI as if typed in a shell: no arguments, its own
// permission settings. Paths are resolved at each start, so installing a
// program needs no restart.
type CLI struct {
	Paths   *services.Paths
	Program string
}

// Start implements drivers.Driver.
func (c CLI) Start(ctx context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
	path, err := c.Paths.Find(c.Program)
	if err != nil {
		return nil, err
	}
	return terminal.Driver{Path: path}.Start(ctx, cfg)
}

// ClaudeChat runs the Claude ACP adapter.
type ClaudeChat struct{ Paths *services.Paths }

// Open implements drivers.Converser.
func (c ClaudeChat) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	claude, err := c.Paths.Find(services.ProgramClaude)
	if err != nil {
		return nil, err
	}
	adapter, err := c.Paths.Find(services.ProgramAdapter)
	if err != nil {
		return nil, err
	}
	return acp.Driver{
		Path: adapter, Mode: acp.ClaudeMode(cfg.AllowAll),
		Env: acp.ClaudeEnv(os.Environ(), claude),
	}.Open(ctx, cfg)
}

// CodexChat runs the Codex ACP adapter with the user's codex login.
type CodexChat struct{ Paths *services.Paths }

// Open implements drivers.Converser.
func (c CodexChat) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	codex, err := c.Paths.Find(services.ProgramCodex)
	if err != nil {
		return nil, err
	}
	adapter, err := c.Paths.Find(services.ProgramCodexAdapter)
	if err != nil {
		return nil, err
	}
	mode := acp.CodexMode(cfg.AllowAll)
	return acp.Driver{Path: adapter, Mode: mode, Env: acp.CodexEnv(os.Environ(), codex, mode)}.Open(ctx, cfg)
}

// OpenCodeChat runs OpenCode's own ACP server.
type OpenCodeChat struct{ Paths *services.Paths }

// Open implements drivers.Converser.
func (c OpenCodeChat) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	path, err := c.Paths.Find(services.ProgramOpenCode)
	if err != nil {
		return nil, err
	}
	return acp.Driver{Path: path, Args: acp.OpenCodeArgs, Env: acp.OpenCodeEnv(os.Environ(), cfg.AllowAll)}.Open(ctx, cfg)
}

// AntigravityChat runs the Antigravity CLI's own ACP server with the user's
// Google account.
type AntigravityChat struct{ Paths *services.Paths }

// Open implements drivers.Converser.
func (c AntigravityChat) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	path, err := c.Paths.Find(services.ProgramAntigravity)
	if err != nil {
		return nil, err
	}
	return acp.Driver{
		Path: path, Args: acp.AntigravityArgs(cfg.AllowAll), Mode: acp.AntigravityMode,
		Env: acp.AntigravityEnv(os.Environ()),
	}.Open(ctx, cfg)
}

// Shell is the user's shell, for the terminal tab of a conversation session.
func Shell() drivers.Driver {
	path := os.Getenv("SHELL")
	if path == "" {
		path = defaultShell
	}
	return terminal.Driver{Path: path}
}
