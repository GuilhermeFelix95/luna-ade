package native

import (
	"context"
	"strings"
	"testing"
	"time"

	"luna/internal/agent"
	"luna/internal/drivers"
)

func TestLunaCommands(t *testing.T) {
	name, value, ok := command("@auto-compact-luna 100k\n\nA mensagem acima usa o Planejamento")
	if !ok || name != limitCommand || value != "100k" {
		t.Fatalf("name=%q value=%q", name, value)
	}
	name, value, ok = command("@auto-compact-luna 32k\nleia tudo\n\ne compare")
	if !ok || value != "32k" || rest("@auto-compact-luna 32k\nleia tudo\n\ne compare") != "leia tudo\n\ne compare" {
		t.Fatalf("name=%q value=%q", name, value)
	}
	if got := rest("@compactar\n\nA mensagem acima usa `@luna-plan`"); got != "" {
		t.Fatalf("guide taken as a request: %q", got)
	}
	for _, text := range []string{"explique @compactar", "@compactar agora mesmo por favor", "/compactar", "/auto-compact-luna 100k"} {
		if _, _, ok = command(text); ok {
			t.Errorf("%q taken as a command", text)
		}
	}
	for value, want := range map[string]int{"100k": 100_000, "1M": 1_000_000, "40000": 40_000, "auto": 0} {
		if got, err := tokens(value); err != nil || got != want {
			t.Errorf("%s: %d %v", value, got, err)
		}
	}
	for _, bad := range []string{"", "abc", "10", "31999", "-5k", "999999999m"} {
		if _, err := tokens(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestCommandsSetTheCeilingAndCompactNow(t *testing.T) {
	store := settings{}
	p := providerFunc(func(context.Context, []agent.Message, []agent.Tool) (agent.Message, error) {
		return agent.Message{Text: "resumo"}, nil
	})
	d := Driver{Registry: registry{p}, Store: store}
	conv, err := d.Open(context.Background(), drivers.ConversationConfig{SessionID: "s", Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	defer conv.Stop()
	turn := func(text string) (said string) {
		conv.Prompt(text, nil)
		for {
			select {
			case ev := <-conv.Events():
				switch e := ev.(type) {
				case drivers.Text:
					said += e.Text
				case drivers.TurnEnd:
					if e.Err != nil {
						t.Fatal(e.Err)
					}
					return said
				}
			case <-time.After(5 * time.Second):
				t.Fatal("no answer")
			}
		}
	}
	if said := turn("@auto-compact-luna 100k"); !strings.Contains(said, "100000") || store["s:compact"] != "100000" {
		t.Fatalf("said=%q store=%v", said, store)
	}
	c := conv.(*conversation)
	for range 6 {
		c.history = append(c.history, agent.Message{Role: "user", Text: strings.Repeat("a", 4_000)}, agent.Message{Role: "assistant", Text: "ok"})
	}
	if said := turn("@compactar"); !strings.Contains(said, "Conversa resumida") || !strings.Contains(c.history[0].Text, "resumo") {
		t.Fatalf("said=%q", said)
	}
}

func TestCommandFollowedByARequestRunsBoth(t *testing.T) {
	store := settings{}
	var asked string
	p := providerFunc(func(_ context.Context, messages []agent.Message, _ []agent.Tool) (agent.Message, error) {
		asked = messages[len(messages)-1].Text
		return agent.Message{Text: "feito"}, nil
	})
	d := Driver{Registry: registry{p}, Store: store}
	conv, err := d.Open(context.Background(), drivers.ConversationConfig{SessionID: "s", Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	defer conv.Stop()
	conv.Prompt("@auto-compact-luna 32k\nfaça a tarefa", nil)
	var said string
	for {
		select {
		case ev := <-conv.Events():
			switch e := ev.(type) {
			case drivers.Text:
				said += e.Text
			case drivers.TurnEnd:
				if e.Err != nil || asked != "faça a tarefa" || store["s:compact"] != "32000" || !strings.Contains(said, "32000") || !strings.Contains(said, "feito") {
					t.Fatalf("err=%v asked=%q said=%q", e.Err, asked, said)
				}
				return
			}
		case <-time.After(5 * time.Second):
			t.Fatal("no answer")
		}
	}
}
