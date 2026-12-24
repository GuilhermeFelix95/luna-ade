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
	ProgramEditor  = "editor" // any of editors, unless chosen

	ProgramCodex        = "codex"
	ProgramCodexAdapter = "codex-acp"
	ProgramOpenCode     = "opencode"
	ProgramAntigravity  = "agy"
)

// openCode lists where the OpenCode command line lives. A bare "opencode" comes
// last: the desktop app installs a window under that name.
var openCode = []string{"/usr/share/opencode/opencode-cli", "~/.opencode/bin/opencode", "opencode"}

// editors are graphical ones known to open a file given as argument. Terminal
// editors and xdg-open are left out: the latter may run what it opens.
var editors = []string{"code", "codium", "zed", "gnome-text-editor", "gedit", "kate"}

// Paths finds those programs.
type Paths struct{ store *sqlite.Store }

// NewPaths returns a finder that honours the paths chosen by the user.
func NewPaths(store *sqlite.Store) *Paths { return &Paths{store} }

// Find returns the chosen path, or looks in PATH and ~/.local/bin: apps opened
// from the desktop menu do not always have the latter in PATH.
func (p *Paths) Find(program string) (string, error) {
	names, missing := []string{program}, core.ErrAgentNotFound
	switch program {
	case ProgramAdapter:
		missing = core.ErrNoAdapter
	case ProgramEditor:
		names, missing = editors, core.ErrNoEditor
	case ProgramCodex:
		missing = core.ErrNoCodex
	case ProgramCodexAdapter:
		missing = core.ErrNoCodexACP
	case ProgramOpenCode:
		names, missing = openCode, core.ErrNoOpenCode
	case ProgramAntigravity:
		missing = core.ErrNoAntigravity
	}
	chosen, err := p.store.Setting(program + "_path")
	if err != nil {
		return "", err
	}
	candidates := []string{chosen}
	if chosen == "" {
		candidates = nil
		home, err := os.UserHomeDir()
		for _, name := range names {
			if rest, ok := strings.CutPrefix(name, "~/"); ok {
				name = filepath.Join(home, rest)
			}
			candidates = append(candidates, name)
		}
		for _, name := range names {
			if err == nil && !strings.Contains(name, "/") {
				candidates = append(candidates, filepath.Join(home, ".local", "bin", name))
			}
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
	switch program {
	case ProgramClaude, ProgramAdapter, ProgramEditor, ProgramCodex, ProgramCodexAdapter, ProgramOpenCode,
		ProgramAntigravity:
	default:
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
