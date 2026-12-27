package services

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"luna/internal/core"
)

func TestNewVersionsAreOfferedAndInstalledOnRequest(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	paths := NewPaths(f.sessions.store)

	// Programs that keep their version in a file; "update" writes the next one,
	// except codex, whose updater does nothing.
	dir := t.TempDir()
	install := func(program, current, onUpdate string) {
		path := filepath.Join(dir, program)
		script := "#!/bin/sh\nif [ \"$1\" = update ]; then " + onUpdate + "; else cat \"$0.v\"; fi\n"
		if err := os.WriteFile(path, []byte(script), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path+".v", []byte(current+" (Code)\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := paths.Choose(program, path); err != nil {
			t.Fatal(err)
		}
	}
	install(ProgramClaude, "2.1.353", `echo 2.1.400 > "$0.v"`)
	install(ProgramCodex, "0.179.0", "true")

	latest := map[string]string{
		"/@anthropic-ai/claude-code/latest": `{"version":"2.1.400"}`,
		"/@openai/codex/latest":             `{"version":"0.180.0"}`,
	}
	registry := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Log("asked", r.URL.Path)
		_, _ = w.Write([]byte(latest[r.URL.Path]))
	}))
	defer registry.Close()
	u := NewUpdates(paths, f.sessions)
	u.registry = registry.URL

	got := u.Check()
	t.Logf("offered %+v", got)
	if len(got) != 2 || got[0] != (Update{"claude", "Claude Code", "2.1.353", "2.1.400", "claude update"}) || got[1].Latest != "0.180.0" {
		t.Fatalf("offered %+v", got)
	}

	// A running conversation resumes on the new program, with nothing lost.
	send := func(text string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
	}
	send("antes")
	before := f.sessions.chat(v.ID).done
	after, err := u.Run(ProgramClaude)
	if err != nil || after != "2.1.400" {
		t.Fatalf("update: %q %v", after, err)
	}
	send("context")
	h := f.history(t, v.ID)
	t.Log(h)
	if f.sessions.chat(v.ID).done == before {
		t.Fatal("the old process went on")
	}
	if ref, _ := f.sessions.store.AgentRef(v.ID); ref == "" {
		t.Fatal("the conversation was forgotten")
	}

	if _, err := u.Run(ProgramCodex); err != core.ErrUpdateFailed {
		t.Fatalf("an updater that changed nothing: %v", err)
	}
	if _, err := u.Run("sh"); err != core.ErrNotFound {
		t.Fatalf("an unknown program: %v", err)
	}

	// Offline, nothing is offered.
	latest = nil
	if got := u.Check(); len(got) != 0 {
		t.Fatalf("offered %+v", got)
	}
}

func TestNewerComparesNumbers(t *testing.T) {
	if !newer("2.1.400", "2.1.99") || newer("2.1.99", "2.1.400") || newer("2.1.1", "2.1.1") || newer("", "1.0.0") {
		t.Fatal("wrong order")
	}
}

func TestAutoUpdateSettingDefaultsOnAndPersists(t *testing.T) {
	f := newFixture(t, "true")
	u := NewUpdates(NewPaths(f.sessions.store), f.sessions)

	on, err := u.AutoUpdate()
	if err != nil || !on {
		t.Fatalf("default AutoUpdate: got %v, %v; want true, nil", on, err)
	}
	if err := u.SetAutoUpdate(false); err != nil {
		t.Fatal(err)
	}
	on, err = u.AutoUpdate()
	if err != nil || on {
		t.Fatalf("after SetAutoUpdate(false): got %v, %v; want false, nil", on, err)
	}
	if err := u.SetAutoUpdate(true); err != nil {
		t.Fatal(err)
	}
	on, err = u.AutoUpdate()
	if err != nil || !on {
		t.Fatalf("after SetAutoUpdate(true): got %v, %v; want true, nil", on, err)
	}
}

func TestAdapterAndOpenCodeAreCheckedAndUpdated(t *testing.T) {
	f := newFixture(t, "true")
	paths := NewPaths(f.sessions.store)

	prefix := t.TempDir()
	bin := filepath.Join(prefix, "bin")
	if err := os.MkdirAll(bin, 0o755); err != nil {
		t.Fatal(err)
	}

	// Fake opencode that upgrades on `opencode upgrade`.
	oc := filepath.Join(bin, ProgramOpenCode)
	ocScript := "#!/bin/sh\nif [ \"$1\" = upgrade ]; then echo 0.5.0 > \"$0.v\"; else cat \"$0.v\"; fi\n"
	if err := os.WriteFile(oc, []byte(ocScript), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(oc+".v", []byte("0.4.0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := paths.Choose(ProgramOpenCode, oc); err != nil {
		t.Fatal(err)
	}

	// Fake claude-agent-acp + sibling npm that updates its version file.
	adapter := filepath.Join(bin, ProgramAdapter)
	if err := os.WriteFile(adapter, []byte("#!/bin/sh\ncat \"$0.v\"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(adapter+".v", []byte("0.3.0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	npm := filepath.Join(bin, "npm")
	npmScript := "#!/bin/sh\necho 0.4.2 > \"" + adapter + ".v\"\n"
	if err := os.WriteFile(npm, []byte(npmScript), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := paths.Choose(ProgramAdapter, adapter); err != nil {
		t.Fatal(err)
	}

	latest := map[string]string{
		"/@agentclientprotocol/claude-agent-acp/latest": `{"version":"0.4.2"}`,
		"/opencode-ai/latest":                           `{"version":"0.5.0"}`,
	}
	registry := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(latest[r.URL.Path]))
	}))
	defer registry.Close()

	u := NewUpdates(paths, f.sessions)
	u.registry = registry.URL

	got := u.Check()
	if len(got) != 2 {
		t.Fatalf("expected 2 updates, got %+v", got)
	}
	if after, err := u.Run(ProgramAdapter); err != nil || after != "0.4.2" {
		t.Fatalf("adapter update: %q %v", after, err)
	}
	if after, err := u.Run(ProgramOpenCode); err != nil || after != "0.5.0" {
		t.Fatalf("opencode update: %q %v", after, err)
	}
}

func TestNPMUpdatePassesForceToOverwriteExistingSymlink(t *testing.T) {
	prefix := t.TempDir()
	bin := filepath.Join(prefix, "bin")
	share := filepath.Join(prefix, "share", "claude-agent-acp", "0.119.2")
	if err := os.MkdirAll(bin, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(share, 0o755); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(share, ProgramAdapter)
	if err := os.WriteFile(target, []byte("#!/bin/sh\necho 0.119.2\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	adapter := filepath.Join(bin, ProgramAdapter)
	if err := os.Symlink(target, adapter); err != nil {
		t.Fatal(err)
	}
	npm := filepath.Join(bin, "npm")
	if err := os.WriteFile(npm, []byte("#!/bin/sh\nexit 0\n"), 0o700); err != nil {
		t.Fatal(err)
	}

	var spec updateSpec
	for _, s := range updatable {
		if s.program == ProgramAdapter {
			spec = s
			break
		}
	}
	cmd, err := buildUpdateCmd(context.Background(), spec, adapter)
	if err != nil {
		t.Fatalf("buildUpdateCmd failed: %v", err)
	}
	t.Logf("npm update args: %v", cmd.Args)
	if !slices.Contains(cmd.Args, "--force") {
		t.Fatalf("expected --force in npm update args to overwrite pre-existing symlinks, got %v", cmd.Args)
	}
}
