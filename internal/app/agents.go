package app

import (
	"context"
	"os"

	"luna/internal/drivers"
	"luna/internal/drivers/acp"
	"luna/internal/drivers/terminal"
	"luna/internal/services"
)

// ClaudeCLI runs the unmodified claude CLI. Paths are resolved at each start,
// so installing a program needs no restart.
type ClaudeCLI struct{ Paths *services.Paths }

// Start implements drivers.Driver.
func (c ClaudeCLI) Start(ctx context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
	path, err := c.Paths.Find(services.ProgramClaude)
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
	return acp.Driver{Path: adapter, Args: acp.ClaudeArgs, Env: acp.ClaudeEnv(os.Environ(), claude, cfg.APIKey)}.Open(ctx, cfg)
}

// Shell is the user's shell, for the terminal tab of a conversation session.
func Shell() drivers.Driver {
	path := os.Getenv("SHELL")
	if path == "" {
		path = "/bin/sh"
	}
	return terminal.Driver{Path: path}
}
