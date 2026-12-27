package sqlite

import (
	"path/filepath"
	"strconv"
	"testing"
)

func TestBranchPerRequestIsKeptForWhoAlreadyUsedTheWorktreePlugin(t *testing.T) {
	const key = "plugin:worktree-por-conversa:branch_per_request"
	for on, want := range map[string]string{"on": "on", "": ""} {
		path := filepath.Join(t.TempDir(), "luna.db")
		s, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		if err := s.SetSetting("plugin:worktree-por-conversa", on); err != nil {
			t.Fatal(err)
		}
		// Back to the version before the default changed, as an update finds it.
		if _, err := s.db.Exec("PRAGMA user_version = " + strconv.Itoa(14)); err != nil {
			t.Fatal(err)
		}
		_ = s.Close()
		if s, err = Open(path); err != nil {
			t.Fatal(err)
		}
		got, err := s.Setting(key)
		_ = s.Close()
		if err != nil || got != want {
			t.Fatalf("plugin %q: got %q, %v, want %q", on, got, err, want)
		}
	}
}

func TestOfficialPluginsStayOnOnlyForAnInstallInUse(t *testing.T) {
	for _, used := range []bool{true, false} {
		path := filepath.Join(t.TempDir(), "luna.db")
		s, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		if used {
			if err := s.SetSetting("theme", "luna"); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := s.db.Exec("PRAGMA user_version = " + strconv.Itoa(15)); err != nil {
			t.Fatal(err)
		}
		_ = s.Close()
		if s, err = Open(path); err != nil {
			t.Fatal(err)
		}
		got, err := s.Setting("official-plugin:luna-visuals")
		_ = s.Close()
		if err != nil || (got == "on") != used {
			t.Fatalf("used %v: got %q, %v", used, got, err)
		}
	}
}

func TestAnUpdateTurnsOffPlanningAndTheBrowserLeftOn(t *testing.T) {
	path := filepath.Join(t.TempDir(), "luna.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"official-plugin:luna-plan":    "off",
		"official-plugin:luna-browser": "off",
		"official-plugin:luna-visuals": "on",
		"browser:abc":                  "",
	}
	for key, value := range map[string]string{
		"official-plugin:luna-plan": "on", "official-plugin:luna-browser": "on",
		"official-plugin:luna-visuals": "on", "browser:abc": "auto",
	} {
		if err := s.SetSetting(key, value); err != nil {
			t.Fatal(err)
		}
	}
	// Back to what 0.1.24 left.
	if _, err := s.db.Exec("PRAGMA user_version = " + strconv.Itoa(len(migrations)-1)); err != nil {
		t.Fatal(err)
	}
	_ = s.Close()
	if s, err = Open(path); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	for key, value := range want {
		got, err := s.Setting(key)
		if err != nil || got != value {
			t.Fatalf("%s: got %q, %v, want %q", key, got, err, value)
		}
	}
}
