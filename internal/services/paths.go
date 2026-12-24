package services

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"luna/internal/core"
	"luna/internal/store/sqlite"
)

// Programs Luna runs but does not install.
const (
	ProgramClaude  = "claude"
	ProgramAdapter = "claude-agent-acp"
)

// Paths finds those programs.
type Paths struct{ store *sqlite.Store }

// NewPaths returns a finder that honours the paths chosen by the user.
func NewPaths(store *sqlite.Store) *Paths { return &Paths{store} }

// Find returns the chosen path, or looks in PATH and ~/.local/bin: apps opened
// from the desktop menu do not always have the latter in PATH.
func (p *Paths) Find(program string) (string, error) {
	missing := core.ErrAgentNotFound
	if program == ProgramAdapter {
		missing = core.ErrNoAdapter
	}
	chosen, err := p.store.Setting(program + "_path")
	if err != nil {
		return "", err
	}
	candidates := []string{chosen}
	if chosen == "" {
		candidates = []string{program}
		if home, err := os.UserHomeDir(); err == nil {
			candidates = append(candidates, filepath.Join(home, ".local", "bin", program))
		}
	}
	for _, c := range candidates {
		if path, err := exec.LookPath(c); err == nil {
			return filepath.Abs(path)
		}
	}
	return "", missing
}

// Choose records the path the user picked for a program.
func (p *Paths) Choose(program, path string) error {
	if program != ProgramClaude && program != ProgramAdapter {
		return core.ErrNotFound
	}
	return p.store.SetSetting(program+"_path", path)
}

// Version runs `path --version` and returns its first line, or "".
func (p *Paths) Version(path string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, path, "--version").Output()
	if err != nil {
		return ""
	}
	line, _, _ := strings.Cut(string(out), "\n")
	return strings.TrimSpace(line[:min(len(line), 80)])
}
