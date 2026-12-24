package services

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/acp"
	"luna/internal/drivers/acp/acptest"
)

// The test binary doubles as the agent process.
func TestMain(m *testing.M) {
	if os.Getenv("LUNA_FAKE_AGENT") != "" {
		acptest.Run()
		return
	}
	os.Exit(m.Run())
}

type memoryKey struct{ key string }

func (k *memoryKey) Get() (string, error) { return k.key, nil }
func (k *memoryKey) Set(v string) error   { k.key = v; return nil }
func (k *memoryKey) Delete() error        { k.key = ""; return nil }

type fakeChat struct{ driver acp.Driver }

func (f fakeChat) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	return f.driver.Open(ctx, cfg)
}

func (f fixture) conversation(t *testing.T) core.Session {
	t.Helper()
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.projects.Trust(p.ID); err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "conversa", false)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

// history renders the conversation as "type:text" lines.
func (f fixture) history(t *testing.T, id string) string {
	t.Helper()
	items, err := f.sessions.History(id)
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for _, i := range items {
		b.WriteString(i.Type + ":" + i.Title + i.Text)
		if i.Resolved {
			b.WriteString(" [" + i.Answer + "]")
		}
		b.WriteString("\n")
	}
	return b.String()
}

func (f fixture) until(t *testing.T, id, status string) {
	t.Helper()
	eventually(t, status+" (is "+f.rec.statusOf(id)+")", func() bool { return f.rec.statusOf(id) == status })
}

func (f fixture) approval(t *testing.T, id string) core.Item {
	t.Helper()
	f.until(t, id, core.StatusWaiting)
	items, err := f.sessions.History(id)
	if err != nil {
		t.Fatal(err)
	}
	return items[len(items)-1]
}

func TestConversationNeedsAKey(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if err := f.sessions.Prompt(v.ID, "olá"); !errors.Is(err, core.ErrAuthRequired) {
		t.Fatalf("got %v, want auth_required", err)
	}
	if h := f.history(t, v.ID); h != "" {
		t.Errorf("history %q", h)
	}
}

func TestPromptApproveAndCancel(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if err := f.sessions.SetKey("test-key"); err != nil {
		t.Fatal(err)
	}
	prompt := func(text string) {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
	}

	prompt("olá")
	f.until(t, v.ID, core.StatusIdle)
	want := "user:olá\nplan:\ntool:Ler arquivo\nmessage:echo: olá\n"
	if got := f.history(t, v.ID); got != want {
		t.Fatalf("history %q, want %q", got, want)
	}

	prompt("run go test")
	item := f.approval(t, v.ID)
	if item.Text != "go test" || item.Resolved {
		t.Fatalf("approval %+v", item)
	}
	if err := f.sessions.Prompt(v.ID, "outra"); !errors.Is(err, core.ErrBusy) {
		t.Errorf("got %v, want busy", err)
	}
	if err := f.sessions.Respond(v.ID, item.RequestID, "allow"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := f.history(t, v.ID); !strings.HasSuffix(got, "approval:Executar comandogo test [allow]\nmessage:answer:allow\n") {
		t.Fatalf("history %q", got)
	}

	prompt("run rm -rf x")
	f.approval(t, v.ID)
	if err := f.sessions.Cancel(v.ID); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := f.history(t, v.ID); !strings.Contains(got, "rm -rf x []\n") {
		t.Errorf("history %q", got)
	}

	// A new process (here after a key change) resumes and keeps appending.
	if err := f.sessions.SetKey("another-key"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusExited)
	prompt("env ANTHROPIC_API_KEY")
	f.until(t, v.ID, core.StatusIdle)
	got := f.history(t, v.ID)
	if !strings.HasPrefix(got, want) || strings.Contains(got, notResumed) {
		t.Errorf("history %q", got)
	}
	if err := f.sessions.Delete(v.ID); err != nil {
		t.Fatal(err)
	}
	if items, _ := f.sessions.store.Items(v.ID); len(items) != 0 {
		t.Error("history survived the session")
	}
}

func TestShellExitKeepsConversationStatus(t *testing.T) {
	f := newFixture(t, "exit 3")
	v := f.conversation(t)
	f.start(t, v.ID)
	eventually(t, "shell exit", func() bool {
		f.rec.mu.Lock()
		defer f.rec.mu.Unlock()
		return f.rec.shell[v.ID] == 3
	})
	if got, _ := f.sessions.List(); got[0].Status != core.StatusIdle {
		t.Errorf("status %q", got[0].Status)
	}
}

func TestRefusedKeyIsExplained(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if err := f.sessions.SetKey("bad-key"); err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Prompt(v.ID, "reject key"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := f.history(t, v.ID); got != "user:reject key\nerror:"+keyRefused+"\n" {
		t.Errorf("history %q", got)
	}
}

// Codex and OpenCode use their own login: no key in Luna.
func TestOtherAgentsNeedNoKeyAndKeepTheMode(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.projects.Trust(p.ID); err != nil {
		t.Fatal(err)
	}
	for _, agent := range []string{core.AgentCodex, core.AgentOpenCode} {
		v, err := f.sessions.Create(p.ID, agent, agent, agent == core.AgentCodex)
		if err != nil {
			t.Fatal(err)
		}
		if err := f.sessions.Prompt(v.ID, "olá"); err != nil {
			t.Fatal(agent, err)
		}
		f.until(t, v.ID, core.StatusIdle)
		if got := f.history(t, v.ID); !strings.Contains(got, "echo: olá") {
			t.Errorf("history %q", got)
		}
	}
	all, err := f.sessions.List()
	if err != nil || len(all) != 2 {
		t.Fatal(all, err)
	}
	for _, v := range all {
		if v.AllowAll != (v.AgentID == core.AgentCodex) {
			t.Errorf("%s allowAll %v", v.AgentID, v.AllowAll)
		}
	}
}
