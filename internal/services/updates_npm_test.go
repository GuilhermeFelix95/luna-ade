package services

import (
	"os"
	"path/filepath"
	"testing"
)

// Codex installed by npm under a folder of the user: its updater runs npm,
// which writes to the system's folder unless told otherwise.
func TestAnNpmProgramIsUpdatedWhereItIsInstalled(t *testing.T) {
	f := newFixture(t, "true")
	paths := NewPaths(f.sessions.store)
	prefix, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	pkg := filepath.Join(prefix, "lib", "node_modules", "@openai", "codex", "bin")
	bin := filepath.Join(prefix, "bin")
	for _, dir := range []string{pkg, bin} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	script := `#!/bin/sh
here=$(dirname "$(readlink -f "$0")")
if [ "$1" != update ]; then cat "$here/version" 2>/dev/null || echo 0.179.0; exit; fi
if [ "$npm_config_prefix" != "` + prefix + `" ]; then echo "EACCES: prefix=$npm_config_prefix" >&2; exit 243; fi
case "$PATH" in "` + bin + `":*) ;; *) echo "npm not found first: $PATH" >&2; exit 127 ;; esac
echo 0.180.0 > "$here/version"
`
	if err := os.WriteFile(filepath.Join(pkg, "codex.js"), []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(bin, "codex")
	if err := os.Symlink(filepath.Join(pkg, "codex.js"), link); err != nil {
		t.Fatal(err)
	}
	if err := paths.Choose(ProgramCodex, link); err != nil {
		t.Fatal(err)
	}

	after, err := NewUpdates(paths, f.sessions).Run(ProgramCodex)
	t.Logf("updated to %q, %v", after, err)
	if err != nil || after != "0.180.0" {
		t.Fatalf("update: %q %v", after, err)
	}
}
