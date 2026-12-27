package services

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
	"luna/internal/store/sqlite"
)

func TestPluginsAreOffUntilTurnedOnAndServeOnlyTheirFolder(t *testing.T) {
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	dir, outside := t.TempDir(), filepath.Join(t.TempDir(), "secret.ts")
	write := func(path, text string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(outside, "secret")
	write(filepath.Join(dir, "notas", "plugin.json"), `{"name":"Notas","main":"main.ts","themes":[{"id":"verde","name":"Verde","file":"verde.css"}]}`)
	write(filepath.Join(dir, "notas", "main.ts"), "export default () => {}")
	write(filepath.Join(dir, "notas", "verde.css"), ":root{}")
	write(filepath.Join(dir, "quebrado", "plugin.json"), `{"main":"../fora.ts"}`)
	if err := os.Symlink(outside, filepath.Join(dir, "notas", "link.ts")); err != nil {
		t.Fatal(err)
	}

	plugins := NewPlugins(store, dir, false)
	list, err := plugins.List()
	if err != nil || len(list) != len(builtinPlugins)+2 {
		t.Fatalf("list %+v %v", list, err)
	}
	byID := map[string]Plugin{}
	for _, item := range list {
		byID[item.ID] = item
	}
	if byID["notas"].Enabled || byID["notas"].Error != "" || byID["quebrado"].Error == "" {
		t.Fatalf("list %+v", list)
	}
	if _, err := plugins.Load("notas"); err == nil {
		t.Fatal("loaded a plugin that is off")
	}
	if err := plugins.SetEnabled("notas", true); err != nil {
		t.Fatal(err)
	}
	code, err := plugins.Load("notas")
	if err != nil || len(code.Files) != 1 || code.Files[0].Path != "main.ts" {
		t.Fatalf("load %+v %v", code, err)
	}
	if _, ok := plugins.Served(code.Base + "main.ts"); ok {
		t.Fatal("served TypeScript before it was compiled")
	}
	if err := plugins.Publish("notas", []string{"compiled"}); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"main.ts": "compiled", "verde.css": ":root{}", "link.ts": ""} {
		if got, _ := plugins.Served(code.Base + name); string(got) != want {
			t.Errorf("%s: %q", name, got)
		}
	}
	if err := plugins.SetEnabled("notas", false); err != nil {
		t.Fatal(err)
	}
	if _, ok := plugins.Served(code.Base + "main.ts"); ok {
		t.Error("still served after being turned off")
	}
	if _, err := NewPlugins(store, dir, true).Load("notas"); err == nil {
		t.Error("loaded with --no-plugins")
	}
}

func TestPluginStorageIsScopedAndValidated(t *testing.T) {
	plugins, _ := testPlugins(t)
	if err := plugins.SetData("notas", "state", `{"count":1}`); err != nil {
		t.Fatal(err)
	}
	if err := plugins.SetData("outro", "state", `{"count":9}`); err != nil {
		t.Fatal(err)
	}
	if got, err := plugins.GetData("notas", "state"); err != nil || got != `{"count":1}` {
		t.Fatalf("got %q err %v", got, err)
	}
	if got, err := plugins.GetData("outro", "state"); err != nil || got != `{"count":9}` {
		t.Fatalf("got %q err %v", got, err)
	}
	if err := plugins.SetData("notas", "bad key!", "x"); err == nil {
		t.Fatal("accepted invalid storage key")
	}
	if err := plugins.SetData("../fora", "state", "x"); err == nil {
		t.Fatal("accepted invalid plugin id")
	}
	if err := plugins.SetData("notas", "big", string(make([]byte, maxPluginDataSize+1))); err == nil {
		t.Fatal("accepted oversized value")
	}
}

func TestPluginStorageKeyQuota(t *testing.T) {
	plugins, _ := testPlugins(t)
	for i := range maxPluginDataKeys {
		if err := plugins.SetData("quota", fmt.Sprintf("k%d", i), "v"); err != nil {
			t.Fatalf("key %d: %v", i, err)
		}
	}
	// Updating an existing key still works at the quota.
	if err := plugins.SetData("quota", "k0", "v2"); err != nil {
		t.Fatalf("update existing key at quota: %v", err)
	}
	// Creating a new key beyond the quota fails.
	if err := plugins.SetData("quota", "overflow", "v"); err == nil {
		t.Fatal("accepted key beyond quota")
	}
}

func TestBuiltinWorktreePluginAutoIsolates(t *testing.T) {
	f := newFixture(t, "true")
	plugins := NewPlugins(f.sessions.store, filepath.Join(f.data, "plugins"), false)
	f.sessions.Plugins = plugins

	list, err := plugins.List()
	if err != nil {
		t.Fatal(err)
	}
	var found bool
	for _, item := range list {
		if item.ID == BuiltinWorktreePluginID {
			found = true
			if item.Enabled {
				t.Fatal("builtin worktree plugin must start disabled")
			}
		}
	}
	if !found {
		t.Fatal("builtin worktree plugin missing from List()")
	}

	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	// Disabled by default: isolate=false stays on main repo path.
	plain, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "normal", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if plain.Branch != "" {
		t.Fatalf("expected no worktree branch when plugin disabled, got %q", plain.Branch)
	}

	// Enabled: still only when asked; the new session screen ticks the box.
	if err := plugins.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	auto, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "nova feature", false, true)
	if err != nil {
		t.Fatal(err)
	}
	if auto.Branch != "feat/nova-feature" || !f.sessions.owns(auto.Worktree) {
		t.Fatalf("expected auto worktree, got branch=%q worktree=%q", auto.Branch, auto.Worktree)
	}
}

func TestBuiltinWorktreePluginRenameTool(t *testing.T) {
	f := newFixture(t, "true")
	plugins := NewPlugins(f.sessions.store, filepath.Join(f.data, "plugins"), false)
	plugins.SetWorktreeRenamer(f.sessions.RenameWorktree)
	f.sessions.Plugins = plugins

	if len(plugins.Tools()) != 0 {
		t.Fatalf("expected no tools while disabled, got %d", len(plugins.Tools()))
	}
	if err := plugins.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	tools := plugins.Tools()
	if len(tools) != 1 || tools[0].PluginID != BuiltinWorktreePluginID || tools[0].Tool.Name != "rename_worktree" {
		t.Fatalf("unexpected tools: %+v", tools)
	}

	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	first, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "", false, true)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := plugins.CallTool(BuiltinWorktreePluginID, "rename_worktree",
		[]byte(`{"type":"feat","slug":"login-oauth","title":"Login com OAuth"}`), first.ID)
	if err != nil {
		t.Fatalf("rename_worktree failed: %v", err)
	}
	if !strings.Contains(string(raw), `"branch":"feat/login-oauth"`) || !strings.Contains(string(raw), `"title":"Login com OAuth"`) {
		t.Fatalf("unexpected tool output: %s", raw)
	}
	updated, err := f.sessions.store.Session(first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Branch != "feat/login-oauth" || updated.Title != "Login com OAuth" {
		t.Fatalf("session not updated: branch=%q title=%q", updated.Branch, updated.Title)
	}

	// Second session with the same slug resolves branch collision with short id suffix.
	second, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "", false, true)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.CallTool(BuiltinWorktreePluginID, "rename_worktree",
		[]byte(`{"type":"feat","slug":"login-oauth","title":"Login OAuth v2"}`), second.ID); err != nil {
		t.Fatalf("second rename_worktree failed: %v", err)
	}
	updated2, err := f.sessions.store.Session(second.ID)
	if err != nil {
		t.Fatal(err)
	}
	wantBranch := "feat/login-oauth-" + second.ID[:4]
	if updated2.Branch != wantBranch || updated2.Title != "Login OAuth v2" {
		t.Fatalf("collision fallback failed: got branch=%q want=%q title=%q", updated2.Branch, wantBranch, updated2.Title)
	}
}

func TestMergedWorktreeSafety(t *testing.T) {
	f := newFixture(t, "true")
	gitIn(t, f.repo, "branch", "-M", "main")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	s := f.sessions
	s.Plugins = NewPlugins(s.store, filepath.Join(f.data, "plugins"), false)
	if err = s.Plugins.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	v, err := s.Create(p.ID, core.AgentClaudeACP, "teste", false, true)
	if err != nil {
		t.Fatal(err)
	}
	gitIn(t, v.Worktree, "commit", "--allow-empty", "-m", "feature")
	gitIn(t, f.repo, "merge", "--ff-only", v.Branch)
	file := filepath.Join(v.Worktree, "pendente")
	if err = os.WriteFile(file, []byte("local"), 0600); err != nil {
		t.Fatal(err)
	}
	m, err := s.MergedSessions()
	if err != nil || !m[v.ID] {
		t.Fatalf("merge %v %v", m, err)
	}
	if _, err = os.Stat(file); err != nil {
		t.Fatalf("consulta removeu trabalho local: %v", err)
	}
	if state, err := s.FinishMerged(v.ID); err != nil || state != "blocked" {
		t.Fatalf("dirty: %s %v", state, err)
	}
	if err = os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(v.Worktree, ".gitignore"), []byte("pendente\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitIn(t, v.Worktree, "add", ".gitignore")
	gitIn(t, v.Worktree, "commit", "-m", "ignore")
	if state, _ := s.FinishMerged(v.ID); state != "blocked" {
		t.Fatalf("new commit: %s", state)
	}
	gitIn(t, f.repo, "merge", "--ff-only", v.Branch)
	if err = os.WriteFile(file, []byte("secret"), 0600); err != nil {
		t.Fatal(err)
	}
	if state, _ := s.FinishMerged(v.ID); state != "blocked" {
		t.Fatalf("ignored: %s", state)
	}
	if err = os.Remove(file); err != nil {
		t.Fatal(err)
	}
	s.setStatus(v.ID, core.StatusRunning, 0)
	if state, _ := s.FinishMerged(v.ID); state != "busy" {
		t.Fatal(state)
	}
	s.setStatus(v.ID, core.StatusIdle, 0)
	if state, err := s.FinishMerged(v.ID); err != nil || state != "main" {
		t.Fatalf("clean: %s %v", state, err)
	}
	after, err := s.store.Session(v.ID)
	if err != nil || after.ArchivedAt == 0 || after.Branch != "" {
		t.Fatalf("archive: %+v %v", after, err)
	}
}

func TestWorktreeBranchPerRequest(t *testing.T) {
	f := newFixture(t, "true")
	plugins := NewPlugins(f.sessions.store, filepath.Join(f.data, "plugins"), false)
	f.sessions.Plugins = plugins

	if plugins.WorktreeBranchPerRequest() {
		t.Fatal("expected branch-per-request to default to false")
	}
	if err := plugins.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	if err := plugins.SetWorktreeBranchPerRequest(true); err != nil {
		t.Fatal(err)
	}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "teste", false, true)
	if err != nil {
		t.Fatal(err)
	}
	if hook := f.sessions.worktreePromptHook(v); !strings.Contains(hook, "branches por pedido") {
		t.Fatalf("expected branch-per-request hook when enabled, got %q", hook)
	}
	if err := plugins.SetWorktreeBranchPerRequest(false); err != nil {
		t.Fatal(err)
	}
	if plugins.WorktreeBranchPerRequest() {
		t.Fatal("expected branch-per-request to be false after toggle")
	}
	if hook := f.sessions.worktreePromptHook(v); strings.Contains(hook, "branches por pedido") {
		t.Fatalf("did not expect branch-per-request hook when disabled, got %q", hook)
	}
}

func TestFreshInstallHasEveryPluginOff(t *testing.T) {
	f := newFixture(t, "true")
	plugins := NewPlugins(f.sessions.store, filepath.Join(f.data, "plugins"), false)

	list, err := plugins.List()
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range list {
		if p.Enabled {
			t.Fatalf("plugin %s is on in a fresh install", p.ID)
		}
	}
	if plugins.WorktreeBranchPerRequest() {
		t.Fatal("a plugin sub-option is on in a fresh install")
	}
	official, err := plugins.OfficialPlugins()
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range official {
		if p.Enabled || f.sessions.officialEnabled(p.ID) {
			t.Fatalf("official plugin %s is on in a fresh install", p.ID)
		}
	}
}
