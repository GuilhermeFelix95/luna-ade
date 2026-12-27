package services

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"luna/internal/core"
)

func TestBrowserAddressesStayOnThisMachine(t *testing.T) {
	for address, ok := range map[string]bool{
		"http://127.0.0.1:9010/mcp":          true,
		"http://localhost:9010/mcp":          true,
		"http://[::1]:9010/mcp":              true,
		"http://192.168.0.2:9010/mcp":        false,
		"http://127.0.0.1.evil.test/mcp":     false,
		"http://user@127.0.0.1:9010/mcp":     false,
		"file:///tmp/a":                      false,
		"http://evil.test/#http://127.0.0.1": false,
	} {
		if loopback(address) != ok {
			t.Error(address, !ok)
		}
	}
}

func TestLunaBrowserGivesTheAgentTheBrowserUntilTurnedOff(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	t.Cleanup(server.Close)
	home := t.TempDir()
	if err := os.MkdirAll(filepath.Join(home, ".browserclaw"), 0o700); err != nil {
		t.Fatal(err)
	}
	runtime := filepath.Join(home, ".browserclaw", "runtime.json")
	if err := os.WriteFile(runtime, []byte(`{"url":"`+server.URL+`"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	f.sessions.Browser = NewBrowser(f.sessions.store, home)
	f.sessions.Browser.wait = time.Second
	// It arrives off.
	if err := f.sessions.store.SetSetting(officialPluginPrefix+browserCommand, "on"); err != nil {
		t.Fatal(err)
	}
	ask := func(text, want string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
		got := strings.TrimSpace(f.history(t, v.ID))
		if last := got[strings.LastIndex(got, "\n")+1:]; !strings.Contains(last, want) {
			t.Fatalf("%q: %q, want %q", text, last, want)
		}
	}
	on := func(want bool) {
		t.Helper()
		if got, err := f.sessions.BrowserOn(v.ID); err != nil || got != want {
			t.Fatal("browser on:", got, err)
		}
	}
	given := "servers: luna-browser " + server.URL + "/mcp"

	ask("mcp", "servers:")
	on(false)
	ask("@luna-browser abra o site", "feito no navegador")
	on(true)
	ask("mcp", given) // the whole conversation, without saying it again
	if err := f.sessions.BrowserOff(v.ID); err != nil {
		t.Fatal(err)
	}
	ask("mcp", "servers:")
	if !strings.Contains(f.history(t, v.ID), "user:@luna-browser abra o site\n") {
		t.Fatal("the history does not keep what was typed")
	}

	// A browser that does not answer and is not installed: nothing is sent.
	server.Close()
	t.Setenv("PATH", t.TempDir())
	before := f.history(t, v.ID)
	if err := f.sessions.Prompt(v.ID, "@luna-browser de novo"); err == nil || !strings.Contains(err.Error(), "não encontrado") {
		t.Fatal(err)
	}
	on(false)
	if f.history(t, v.ID) != before {
		t.Fatal("the message was sent")
	}
}

func TestAClosedBrowserIsOpenedAndItsNewAddressUsed(t *testing.T) {
	f := newFixture(t, "true")
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	t.Cleanup(server.Close)
	home, bin := t.TempDir(), t.TempDir()
	dir := filepath.Join(home, ".browserclaw")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	// Stands for the browser: it publishes where it answers as it starts.
	script := "#!/bin/sh\nprintf '{\"url\":\"" + server.URL + "\"}' > '" + dir + "/runtime.json'\n"
	if err := os.WriteFile(filepath.Join(bin, browserProgram), []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin)
	b := NewBrowser(f.sessions.store, home)
	b.wait = 5 * time.Second
	address, err := b.Ready(t.Context())
	if err != nil || address != server.URL+"/mcp" {
		t.Fatal(address, err)
	}
}
