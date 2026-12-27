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
