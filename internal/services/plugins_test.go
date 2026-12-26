package services

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"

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
	if err != nil || len(list) != 2 {
		t.Fatalf("list %+v %v", list, err)
	}
	if list[0].Enabled || list[0].Error != "" || list[1].Error == "" {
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
