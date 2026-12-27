package services

import (
	"testing"

	"luna/internal/core"
)

func TestOfficialPluginsThatAreOnReachNewConversations(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.Browser = NewBrowser(f.sessions.store, t.TempDir())
	p := NewPlugins(f.sessions.store, t.TempDir(), false)
	if err := f.sessions.Browser.SetAddress("http://127.0.0.1:9/mcp"); err != nil {
		t.Fatal(err)
	}
	check := func(id string, want bool) {
		t.Helper()
		if err := f.sessions.ApplyOfficial(id, core.AgentClaudeACP); err != nil {
			t.Fatal(err)
		}
		question, err := f.sessions.QuestionOn(id)
		if err != nil {
			t.Fatal(err)
		}
		browser, err := f.sessions.BrowserOn(id)
		if err != nil || question != want || browser != want {
			t.Fatalf("question %v browser %v, want %v (%v)", question, browser, want, err)
		}
	}
	check("off", false)
	for _, id := range []string{questionCommand, browserCommand} {
		if err := p.SetOfficialEnabled(id, true); err != nil {
			t.Fatal(err)
		}
	}
	check("on", true)
}
