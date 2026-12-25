package main

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// preparePlatform completes PATH: an app opened from Finder gets only the
// system folders, without the agents' CLIs or node.
func preparePlatform() {
	path := filepath.SplitList(os.Getenv("PATH"))
	extra := []string{"/opt/homebrew/bin", "/usr/local/bin"}
	if home, err := os.UserHomeDir(); err == nil {
		extra = append(extra, filepath.Join(home, ".local", "bin"), filepath.Join(home, ".npm-global", "bin"))
	}
	for _, dir := range extra {
		if !slices.Contains(path, dir) {
			path = append(path, dir)
		}
	}
	_ = os.Setenv("PATH", strings.Join(path, string(os.PathListSeparator)))
}
