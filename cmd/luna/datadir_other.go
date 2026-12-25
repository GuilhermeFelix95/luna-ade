//go:build !linux

package main

import (
	"os"
	"path/filepath"
)

// dataDir is %LOCALAPPDATA% on Windows and Application Support on macOS.
func dataDir(folder string) (string, error) {
	base, err := os.UserCacheDir() // LOCALAPPDATA on Windows: data that stays on this machine
	if err == nil && os.PathSeparator == '/' {
		base, err = os.UserConfigDir() // macOS: Application Support, not Caches
	}
	if err != nil {
		return "", err
	}
	return filepath.Join(base, folder), nil
}
