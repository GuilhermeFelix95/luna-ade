package agent

import (
	"os"
	"os/exec"
	"path/filepath"
)

// findCLIBinary resolves a CLI from PATH, falling back to ~/.local/bin for
// apps launched from a desktop environment without user shell PATH entries.
func findCLIBinary(name string) (string, error) {
	if p, err := exec.LookPath(name); err == nil {
		return p, nil
	}
	if !filepath.IsAbs(name) {
		if home, err := os.UserHomeDir(); err == nil {
			candidate := filepath.Join(home, ".local", "bin", name)
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				return candidate, nil
			}
		}
	}
	return "", exec.ErrNotFound
}
