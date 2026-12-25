package app

import (
	"path/filepath"
	"testing"
)

func TestAMacUpdateSwapsTheWholeApp(t *testing.T) {
	for executable, want := range map[string]string{
		"/Applications/Luna.app/Contents/MacOS/luna": "/Applications",
		"/home/u/.local/bin/luna":                    "/home/u/.local/bin",
		"/opt/x/Contents/MacOS/luna":                 "/opt/x/Contents/MacOS",
	} {
		if got := replaced(filepath.FromSlash(executable)); got != filepath.FromSlash(want) {
			t.Errorf("replaced(%q) = %q, want %q", executable, got, want)
		}
	}
}
