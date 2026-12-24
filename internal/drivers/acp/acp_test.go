package acp

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"luna/internal/drivers"
	"luna/internal/drivers/acp/acptest"
)

// The test binary doubles as the agent process.
func TestMain(m *testing.M) {
	if os.Getenv("LUNA_FAKE_SERVER") != "" {
		detach("")
	}
	if os.Getenv("LUNA_FAKE_AGENT") != "" {
		if file := os.Getenv("LUNA_FAKE_DETACH"); file != "" {
			detach(file)
		}
		acptest.Run()
		return
	}
	os.Exit(m.Run())
}

func open(t *testing.T, resume string) drivers.Conversation {
	t.Helper()
	d := Driver{Path: os.Args[0], Env: append(os.Environ(), "LUNA_FAKE_AGENT=1"), Mode: ClaudeMode(false)}
	c, err := d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir(), ResumeID: resume})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Stop() })
	return c
}

// turn sends a prompt and collects the answer, replying to permissions.
func turn(t *testing.T, c drivers.Conversation, prompt string, onPermission func(drivers.Permission)) string {
	t.Helper()
	c.Prompt(prompt, nil)
	var said strings.Builder
	timeout := time.After(10 * time.Second)
	for {
		select {
		case ev := <-c.Events():
			switch e := ev.(type) {
			case drivers.Text:
				said.WriteString(e.Text)
				if e.Text == "waiting" {
					if err := c.Cancel(); err != nil {
						t.Fatal(err)
					}
				}
			case drivers.Permission:
				onPermission(e)
			case drivers.TurnEnd:
				if e.Err != nil {
					t.Fatal(e.Err)
				}
				return said.String()
			case drivers.Exit:
				t.Fatalf("agent exited with %d", e.Code)
			}
		case <-timeout:
			t.Fatalf("no end of turn; got %q", said.String())
		}
	}
}

func TestPromptStreamsInAskingMode(t *testing.T) {
	c := open(t, "")
	if got := turn(t, c, "olá", nil); got != "echo: olá" {
		t.Fatalf("got %q", got)
	}
	// The fake agent starts in "auto", which approves by itself.
	if got := turn(t, c, "mode", nil); got != "default" {
		t.Fatalf("mode %q, want default", got)
	}
}

func TestApproveDenyAndCancel(t *testing.T) {
	c := open(t, "")
	for _, choice := range []string{"allow", "deny"} {
		got := turn(t, c, "run go test ./...", func(p drivers.Permission) {
			if p.Detail != "go test ./..." || len(p.Options) != 2 {
				t.Errorf("request %+v", p)
			}
			if err := c.Respond(p.RequestID, "not-offered"); err == nil {
				t.Error("an option the agent did not offer was accepted")
			}
			if err := c.Respond(p.RequestID, choice); err != nil {
				t.Error(err)
			}
		})
		if got != "answer:"+choice {
			t.Errorf("got %q", got)
		}
	}
	if got := turn(t, c, "run ls", func(drivers.Permission) { _ = c.Cancel() }); got != "answer:cancelled" {
		t.Errorf("got %q", got)
	}
	if got := turn(t, c, "wait", nil); got != "waiting" {
		t.Errorf("got %q", got)
	}
}

func TestResumeAndStop(t *testing.T) {
	c := open(t, "conversation-1")
	if !c.Resumed() || c.Ref() != "conversation-1" {
		t.Fatalf("resumed %v ref %q", c.Resumed(), c.Ref())
	}
	if err := c.Stop(); err != nil {
		t.Fatal(err)
	}
	for range c.Events() { // must close
	}
}

func TestChosenModeIsEnforced(t *testing.T) {
	d := Driver{Path: os.Args[0], Env: append(os.Environ(), "LUNA_FAKE_AGENT=1"), Mode: ClaudeMode(true)}
	c, err := d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir(), AllowAll: true})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = c.Stop() }()
	if got := turn(t, c, "mode", nil); got != "bypassPermissions" {
		t.Fatalf("mode %q", got)
	}
	// A mode the agent does not offer: it must not open in another.
	d.Mode = "missing"
	if c, err := d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir()}); err == nil {
		_ = c.Stop()
		t.Fatal("opened without the chosen mode")
	}
}

// codex-acp asks to edit naming only the paths: the user must see them.
func TestEditApprovalNamesTheFiles(t *testing.T) {
	c := open(t, "")
	var detail string
	turn(t, c, "edit a.txt", func(p drivers.Permission) {
		detail = p.Detail
		t.Logf("title %q detail %q", p.Title, p.Detail)
		_ = c.Respond(p.RequestID, "deny")
	})
	if detail != "a.txt\nb.txt" {
		t.Fatalf("detail %q", detail)
	}
}

func TestAnAgentWithoutHTTPToolsIsNotGivenTheBrowser(t *testing.T) {
	d := Driver{Path: os.Args[0], Env: append(os.Environ(), "LUNA_FAKE_AGENT=1", "LUNA_FAKE_NO_MCP=1")}
	_, err := d.Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir(), Browser: "http://127.0.0.1:1/mcp"})
	if !errors.Is(err, errNoBrowser) || !strings.HasPrefix(err.Error(), "Este agente") {
		t.Fatal(err)
	}
}
