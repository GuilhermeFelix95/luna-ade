package app

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
)

// Claude runs the unmodified claude CLI. It is resolved at each start, so
// installing it needs no restart.
type Claude struct{}

// Start implements drivers.Driver.
func (Claude) Start(ctx context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
	path, err := findClaude()
	if err != nil {
		return nil, err
	}
	return terminal.Driver{Path: path}.Start(ctx, cfg)
}

// findClaude also looks in ~/.local/bin: apps opened from the desktop menu do
// not always have it in PATH.
func findClaude() (string, error) {
	if path, err := exec.LookPath("claude"); err == nil {
		return path, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", core.ErrAgentNotFound
	}
	path, err := exec.LookPath(filepath.Join(home, ".local", "bin", "claude"))
	if err != nil {
		return "", core.ErrAgentNotFound
	}
	return path, nil
}
