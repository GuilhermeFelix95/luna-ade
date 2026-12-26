package services

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"luna/internal/git"
	"luna/internal/store/sqlite"
)

const echoProgram = `package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
)

func main() {
	lines := bufio.NewScanner(os.Stdin)
	for lines.Scan() {
		var r struct {
			ID     int
			Method string
			Params json.RawMessage
		}
		if json.Unmarshal(lines.Bytes(), &r) != nil {
			continue
		}
		switch r.Method {
		case "echo":
			fmt.Printf("{\"id\":%d,\"result\":%s}\n", r.ID, r.Params)
		case "die":
			fmt.Fprintln(os.Stderr, "morri")
			os.Exit(1)
		default:
			fmt.Printf("{\"id\":%d,\"error\":\"desconhecido\"}\n", r.ID)
		}
	}
}
`

func testPlugins(t *testing.T) (*Plugins, func(name, text string)) {
	t.Helper()
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	dir := filepath.Join(t.TempDir(), "plugins")
	plugins := NewPlugins(store, dir, false)
	t.Cleanup(plugins.Close)
	return plugins, func(name, text string) {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

func TestAPluginGoProgramIsBuiltAsideAnswersAndStops(t *testing.T) {
	plugins, write := testPlugins(t)
	write("eco/plugin.json", `{"go":"backend"}`)
	write("eco/backend/go.mod", "module eco\n\ngo 1.22\n")
	write("eco/backend/main.go", echoProgram)
	if err := plugins.SetEnabled("eco", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("eco"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(plugins.dir), "plugin-bin", "eco")); err != nil {
		t.Fatal("binary not in Luna's folder:", err)
	}
	if got, err := plugins.Call("eco", "echo", `{"a":1}`); err != nil || got != `{"a":1}` {
		t.Fatal(got, err)
	}
	if _, err := plugins.Call("eco", "outro", `null`); err == nil || err.Error() != "desconhecido" {
		t.Fatal(err)
	}
	if _, err := plugins.Call("eco", "die", `null`); err == nil || !strings.Contains(err.Error(), "morri") {
		t.Fatal(err)
	}
	if err := plugins.SetEnabled("eco", false); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Call("eco", "echo", `1`); err == nil {
		t.Fatal("a turned off plugin answered")
	}

	write("eco/backend/main.go", "package main\n\nfunc main() { nada() }\n")
	if err := plugins.SetEnabled("eco", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("eco"); err == nil || !strings.Contains(err.Error(), "não compilou") {
		t.Fatal(err)
	}
}

func TestAPluginGoProgramEmitsPushEvents(t *testing.T) {
	plugins, write := testPlugins(t)
	got := make(chan string, 1)
	plugins.OnEvent = func(pluginID, event string, data json.RawMessage) {
		got <- pluginID + ":" + event + ":" + string(data)
	}
	write("pulso/plugin.json", `{"go":"backend"}`)
	write("pulso/backend/go.mod", "module pulso\n\ngo 1.22\n")
	write("pulso/backend/main.go", `package main
import (
	"fmt"
	"os"
)
func main() {
	fmt.Println("{\"event\":\"tick\",\"data\":{\"n\":1}}")
	_, _ = os.Stdin.Read(make([]byte, 1))
}
`)
	if err := plugins.SetEnabled("pulso", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("pulso"); err != nil {
		t.Fatal(err)
	}
	select {
	case msg := <-got:
		if msg != `pulso:tick:{"n":1}` {
			t.Fatalf("unexpected event: %s", msg)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for plugin push event")
	}
}

func TestPluginAddresses(t *testing.T) {
	for address, ok := range map[string]bool{
		"https://github.com/a/b":            true,
		"git@github.com:a/b.git":            true,
		"ssh://git@host/a/b":                true,
		"https://user:pw@github.com/a/b":    false,
		"ssh://git:pw@host/a/b":             false,
		"http://github.com/a/b":             false,
		"file:///tmp/a":                     false,
		"/tmp/a":                            false,
		"ext::sh -c id":                     false,
		"-oProxyCommand=x@host:repo":        false,
		"git@-oProxyCommand=x:repo":         false,
		"ssh://-oProxyCommand=x/repo":       false,
		"https://github.com/a/b?token=abcd": false,
	} {
		if pluginAddress(address) != ok {
			t.Error(address, !ok)
		}
	}
}

func TestProgramWriteQueueCap(t *testing.T) {
	r := &program{}
	r.writeCond = sync.NewCond(&r.writeMu)
	for i := range maxWriteQueue {
		if err := r.enqueue([]byte(`{"id":1}`)); err != nil {
			t.Fatalf("enqueue %d: %v", i, err)
		}
	}
	if err := r.enqueue([]byte(`{"id":2}`)); err == nil {
		t.Fatal("expected error when writeQueue reaches cap")
	}
}

func TestAPluginIsDownloadedOffAndUpdatedOnlyOnRequest(t *testing.T) {
	plugins, _ := testPlugins(t)
	remote := filepath.Join(t.TempDir(), "relogio")
	commit := func(file, text, message string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(remote, file), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
		for _, args := range [][]string{{"add", "-A"}, {"-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", message}} {
			if _, err := git.Plugin(remote, args...); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := os.MkdirAll(remote, 0o700); err != nil {
		t.Fatal(err)
	}
	if _, err := git.Plugin(remote, "init", "-q"); err != nil {
		t.Fatal(err)
	}
	commit("plugin.json", `{"name":"Relógio","version":"1"}`, "primeiro")

	// The address is https; git is told to fetch it from the folder above.
	git.AllowedProtocols += ":file"
	t.Cleanup(func() { git.AllowedProtocols = "https:ssh" })
	t.Setenv("GIT_CONFIG_COUNT", "1")
	t.Setenv("GIT_CONFIG_KEY_0", "url."+remote+".insteadOf")
	t.Setenv("GIT_CONFIG_VALUE_0", "https://example.test/relogio")

	// A plugin of this name that was on before must not come back on.
	if err := plugins.store.SetSetting("plugin:relogio", "on"); err != nil {
		t.Fatal(err)
	}
	if err := plugins.Install("https://example.test/relogio"); err != nil {
		t.Fatal(err)
	}
	list, err := plugins.List()
	var relogio Plugin
	for _, item := range list {
		if item.ID == "relogio" {
			relogio = item
		}
	}
	if err != nil || relogio.ID != "relogio" || relogio.Enabled || relogio.Source != "https://example.test/relogio" {
		t.Fatalf("%+v %v", list, err)
	}
	if err := plugins.Install("https://example.test/relogio"); err == nil {
		t.Fatal("overwrote a plugin")
	}
	if u, err := plugins.CheckUpdate("relogio"); err != nil || len(u.Commits) != 0 {
		t.Fatal(u, err)
	}
	commit("plugin.json", `{"name":"Relógio","version":"2"}`, "segundo")
	u, err := plugins.CheckUpdate("relogio")
	if err != nil || len(u.Commits) != 1 || !strings.HasSuffix(u.Commits[0], "segundo") {
		t.Fatal(u, err)
	}
	manifest := filepath.Join(plugins.dir, "relogio", "plugin.json")
	original, _ := os.ReadFile(manifest)
	_ = os.WriteFile(manifest, []byte(`{"name":"meu"}`), 0o600)
	if err := plugins.Update("relogio", u.Target); err == nil {
		t.Fatal("updated over a change made by hand")
	}
	_ = os.WriteFile(manifest, original, 0o600)
	if err := plugins.Update("relogio", u.Target); err != nil {
		t.Fatal(err)
	}
	list, _ = plugins.List()
	relogio = Plugin{}
	for _, item := range list {
		if item.ID == "relogio" {
			relogio = item
		}
	}
	if relogio.Version != "2" {
		t.Fatalf("%+v", list)
	}
}
