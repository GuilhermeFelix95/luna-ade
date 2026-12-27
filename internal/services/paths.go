package services

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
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

// searchDirs returns common user and system binary directories that desktop
// launches may omit from PATH.
func searchDirs(home string) []string {
	dirs := []string{
		"/opt/homebrew/bin",
		"/usr/local/bin",
	}
	if home == "" {
		return dirs
	}
	userDirs := []string{
		filepath.Join(home, ".local", "bin"),
		filepath.Join(home, ".npm-global", "bin"),
		filepath.Join(home, ".bun", "bin"),
		filepath.Join(home, ".volta", "bin"),
		filepath.Join(home, ".asdf", "shims"),
		filepath.Join(home, ".cargo", "bin"),
	}
	if matches, err := filepath.Glob(filepath.Join(home, ".nvm", "versions", "node", "*", "bin")); err == nil {
		slices.Sort(matches)
		slices.Reverse(matches) // prefer newer Node versions
		userDirs = append(userDirs, matches...)
	}
	return append(userDirs, dirs...)
}

// enrichedPath returns os.Getenv("PATH") with missing searchDirs appended.
func enrichedPath(home string) string {
	current := os.Getenv("PATH")
	parts := filepath.SplitList(current)
	for _, d := range searchDirs(home) {
		if !slices.Contains(parts, d) {
			parts = append(parts, d)
		}
	}
	return strings.Join(parts, string(os.PathListSeparator))
}

// Find returns the chosen path if it still exists, or falls back to PATH and
// common user/system bin directories: apps opened from the desktop menu do not
// always inherit those directories in PATH.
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
	if chosen != "" {
		if path, err := exec.LookPath(chosen); err == nil {
			return filepath.Abs(path)
		}
	}
	var candidates []string
	home, homeErr := os.UserHomeDir()
	for _, name := range names {
		if rest, ok := strings.CutPrefix(name, "~/"); ok {
			if homeErr != nil {
				continue
			}
			name = filepath.Join(home, rest)
		}
		candidates = append(candidates, name)
	}
	if homeErr == nil {
		dirs := searchDirs(home)
		for _, name := range names {
			if !strings.Contains(name, "/") {
				for _, dir := range dirs {
					candidates = append(candidates, filepath.Join(dir, name))
				}
			}
		}
	}
	var found []string
	seen := make(map[string]struct{})
	for _, c := range candidates {
		path, err := exec.LookPath(c)
		if err != nil {
			continue
		}
		abs, err := filepath.Abs(path)
		if err != nil {
			continue
		}
		// Deduplicate symlinks pointing to the exact same binary.
		key := abs
		if real, err := filepath.EvalSymlinks(abs); err == nil {
			key = real
		}
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		found = append(found, abs)
		if program == ProgramEditor {
			return abs, nil
		}
	}
	if len(found) == 0 {
		return "", missing
	}
	if len(found) == 1 {
		return found[0], nil
	}
	// Multiple copies of the same CLI exist: prefer the highest semantic version
	// so Luna always runs the updated binary. Ties keep discovery priority.
	versions := make([]string, len(found))
	var wg sync.WaitGroup
	for i, path := range found {
		wg.Go(func() {
			versions[i] = version.FindString(p.Version(path))
		})
	}
	wg.Wait()
	bestIdx := 0
	for i := 1; i < len(found); i++ {
		if newer(versions[i], versions[bestIdx]) {
			bestIdx = i
		}
	}
	return found[bestIdx], nil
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
