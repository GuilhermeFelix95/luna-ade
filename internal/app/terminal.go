// Package app adapts Luna's services to Wails.
package app

import (
	"context"
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
	"luna/internal/services"
)

// Output is a chunk of terminal output; Data is base64 so that a split UTF-8
// sequence survives the trip.
type Output struct {
	RunID string `json:"runId"`
	Data  string `json:"data"`
}

// Exit reports the end of a run.
type Exit struct {
	RunID string `json:"runId"`
	Code  int    `json:"code"`
}

func init() {
	application.RegisterEvent[Output]("terminal.output")
	application.RegisterEvent[Exit]("terminal.exit")
}

// Terminal is the service bound to the frontend. No method takes a path: the
// folder only comes from the native dialog.
type Terminal struct {
	service *services.Terminal
}

// NewTerminal wires the service to the claude CLI and to UI events.
func NewTerminal() *Terminal {
	return &Terminal{service: services.NewTerminal(claude{}, events{})}
}

// PickFolder opens the native folder dialog. It returns "" if cancelled.
func (t *Terminal) PickFolder() (string, error) {
	dir, err := application.Get().Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("Escolher pasta").
		PromptForSingleSelection()
	if err != nil || dir == "" {
		return "", err
	}
	t.service.SetDir(dir)
	return dir, nil
}

// Trust records that the user trusts the picked folder.
func (t *Terminal) Trust() { t.service.Trust() }

// Start launches claude in the trusted folder.
func (t *Terminal) Start(runID string, cols, rows uint16) error {
	return t.service.Start(context.Background(), runID, cols, rows)
}

// Write sends keyboard input.
func (t *Terminal) Write(data string) error { return t.service.Write(data) }

// Resize changes the terminal size.
func (t *Terminal) Resize(cols, rows uint16) error { return t.service.Resize(cols, rows) }

// ServiceShutdown ends the agent process when the app quits.
func (t *Terminal) ServiceShutdown() error {
	t.service.Stop()
	return nil
}

type events struct{}

func (events) Output(runID string, data []byte) {
	application.Get().Event.Emit("terminal.output", Output{runID, base64.StdEncoding.EncodeToString(data)})
}

func (events) Exit(runID string, code int) {
	application.Get().Event.Emit("terminal.exit", Exit{runID, code})
}

// claude resolves the CLI at each start, so installing it needs no restart.
type claude struct{}

func (claude) Start(ctx context.Context, cfg drivers.StartConfig) (drivers.Terminal, error) {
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
