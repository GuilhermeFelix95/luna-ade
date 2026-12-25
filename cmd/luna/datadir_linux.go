package main

import (
	"os"
	"path/filepath"
)

// dataDir follows the XDG base directory spec.
func dataDir(folder string) (string, error) {
	if dir := os.Getenv("XDG_DATA_HOME"); filepath.IsAbs(dir) {
		return filepath.Join(dir, folder), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".local", "share", folder), nil
}
