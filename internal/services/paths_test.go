package services

import (
	"os"
	"path/filepath"
	"testing"

	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
)

func writeFakeBin(t *testing.T, dir, name string) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte("#!/bin/sh\nexit 0\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestFindFallsBackFromBrokenChosenPathWithoutClearingSetting(t *testing.T) {
	store := newFixture(t, "true").sessions.store
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", "")

	paths := NewPaths(store)

	broken := filepath.Join(t.TempDir(), "missing-claude")
	if err := paths.Choose(ProgramClaude, broken); err != nil {
		t.Fatal(err)
	}
	want := writeFakeBin(t, filepath.Join(home, ".npm-global", "bin"), ProgramClaude)

	got, err := paths.Find(ProgramClaude)
	if err != nil {
		t.Fatalf("expected fallback to find claude, got err: %v", err)
	}
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
	saved, err := store.Setting(ProgramClaude + "_path")
	if err != nil {
		t.Fatal(err)
	}
	if saved != broken {
		t.Fatalf("saved setting changed: got %q, want %q", saved, broken)
	}
}

func TestFindChecksNvmAndBunDirs(t *testing.T) {
	store := newFixture(t, "true").sessions.store
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", "")

	paths := NewPaths(store)

	older := writeFakeBin(t, filepath.Join(home, ".nvm", "versions", "node", "v20.0.0", "bin"), ProgramCodex)
	newer := writeFakeBin(t, filepath.Join(home, ".nvm", "versions", "node", "v22.1.0", "bin"), ProgramCodex)
	bunBin := writeFakeBin(t, filepath.Join(home, ".bun", "bin"), ProgramAdapter)

	gotCodex, err := paths.Find(ProgramCodex)
	if err != nil {
		t.Fatal(err)
	}
	if gotCodex != newer {
		t.Fatalf("codex: got %q, want newer %q (not %q)", gotCodex, newer, older)
	}

	gotAdapter, err := paths.Find(ProgramAdapter)
	if err != nil {
		t.Fatal(err)
	}
	if gotAdapter != bunBin {
		t.Fatalf("adapter: got %q, want %q", gotAdapter, bunBin)
	}
}

func TestStartInstallRejectsUnknownAndLinkOnlyPrograms(t *testing.T) {
	paths := NewPaths(newFixture(t, "true").sessions.store)
	sink := &loginRecorder{exit: make(chan int, 2)}
	login := NewLogin(paths, sink, func(path string, args []string) drivers.Driver {
		return terminal.Driver{Path: path, Args: args}
	})
	if err := login.StartInstall("unknown-cli", 80, 20); err == nil {
		t.Fatal("expected error for unknown program")
	}
	if err := login.StartInstall(ProgramAntigravity, 80, 20); err == nil {
		t.Fatal("expected error for link-only program")
	}
	if len(InstallCommands()) != 6 {
		t.Fatalf("expected 6 install entries, got %d", len(InstallCommands()))
	}
}

func TestFindPrefersNewerVersionAcrossMultipleLocations(t *testing.T) {
	store := newFixture(t, "true").sessions.store
	home := t.TempDir()
	pathDir := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", pathDir)

	// Older copy on PATH, newer copy in ~/.local/bin.
	oldBin := filepath.Join(pathDir, ProgramClaude)
	if err := os.WriteFile(oldBin, []byte("#!/bin/sh\necho 2.1.100\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	localBinDir := filepath.Join(home, ".local", "bin")
	if err := os.MkdirAll(localBinDir, 0o755); err != nil {
		t.Fatal(err)
	}
	newBin := filepath.Join(localBinDir, ProgramClaude)
	if err := os.WriteFile(newBin, []byte("#!/bin/sh\necho 2.1.400\n"), 0o700); err != nil {
		t.Fatal(err)
	}

	got, err := NewPaths(store).Find(ProgramClaude)
	if err != nil {
		t.Fatal(err)
	}
	if got != newBin {
		t.Fatalf("got %q, want newer %q (not %q)", got, newBin, oldBin)
	}
}
