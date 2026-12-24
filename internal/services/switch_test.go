package services

import (
	"strings"
	"testing"

	"luna/internal/core"
)

func TestSwitchingModelOrProviderCarriesTheHistory(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	// The fake agent echoes only the message; "context" answers with the rest.
	send := func(text string) string {
		t.Helper()
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
		h := f.history(t, v.ID)
		return h[strings.LastIndex(h, "user:"+text):]
	}
	ref := func() string {
		r, err := f.sessions.store.AgentRef(v.ID)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}

	send("pedido original")
	if got := send("context"); strings.Contains(got, "pedido original") {
		t.Fatalf("history was sent without a switch: %s", got)
	}

	if _, err := f.sessions.Choose(v.AgentID, v.ID, core.KindModel, "small"); err != nil {
		t.Fatal(err)
	}
	if ref() != "" {
		t.Fatal("the old conversation was kept after the model changed")
	}
	got := send("context")
	t.Log(got)
	if !strings.Contains(got, "Usuário: pedido original") || !strings.Contains(got, "Agente: echo: pedido original") {
		t.Fatalf("history missing after model change: %s", got)
	}

	if err := f.sessions.Switch(v.ID, core.AgentCodex); err != nil {
		t.Fatal(err)
	}
	now, err := f.sessions.store.Session(v.ID)
	if err != nil || now.AgentID != core.AgentCodex || ref() != "" {
		t.Fatalf("session after switch: %+v %v", now, err)
	}
	if got := send("context"); !strings.Contains(got, "Usuário: pedido original") {
		t.Fatalf("history missing after provider change: %s", got)
	}
	if err := f.sessions.Switch(v.ID, "claude-terminal"); err == nil {
		t.Fatal("a conversation became a terminal session")
	}
}

func TestHandoffKeepsTheRequestAndTheLatestWithinTheCap(t *testing.T) {
	if got := handoff([]core.Item{{Type: core.ItemError, Text: "x"}}); got != "" {
		t.Fatalf("nothing was said: %q", got)
	}
	items := []core.Item{
		{Type: core.ItemUser, Text: "pedido original"},
		{Type: core.ItemThought, Text: "segredo do raciocínio"},
	}
	for range 100 {
		items = append(items, core.Item{Type: core.ItemMessage, Text: strings.Repeat("á", 1000)})
	}
	items = append(items, core.Item{Type: core.ItemTool, Title: "Rodar testes", Status: "completed"})
	got := handoff(items)
	t.Logf("%d bytes", len(got))
	if len(got) > handoffChars+len(handoffHeader) {
		t.Fatalf("over the cap: %d", len(got))
	}
	for _, want := range []string{"Usuário: pedido original", omitted, "Ferramenta: Rodar testes (completed)"} {
		if !strings.Contains(got, want) {
			t.Fatalf("lacks %q", want)
		}
	}
	if strings.Contains(got, "segredo") {
		t.Fatal("reasoning was sent")
	}
}
