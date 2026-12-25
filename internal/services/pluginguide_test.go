package services

import (
	"strings"
	"testing"

	"luna/internal/core"
)

func TestLunaPluginSendsTheGuideAndKeepsWhatWasTyped(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.PluginDir = "/dados/plugins"
	v := f.conversation(t)

	list := WithBuiltins([]core.Command{{Name: "craft"}, {Name: "luna-plugin", Description: "do agente"}})
	if len(list) != 6 || list[0].Name != "luna-plugin" || list[1].Name != "luna-prompt-system" || list[2].Name != "luna-visuals" || list[3].Name != "luna-browser" || list[4].Name != "luna-plan" || list[0].Description == "do agente" {
		t.Fatalf("commands %+v", list)
	}

	const typed = "@luna-plugin um painel de tarefas"
	if err := f.sessions.Prompt(v.ID, typed); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	h := f.history(t, v.ID)
	t.Log(h)
	if !strings.Contains(h, "user:"+typed+"\n") || strings.Contains(h, "user:"+typed+"\n\n# Guia") {
		t.Fatal("the conversation should keep only what was typed")
	}
	if !strings.Contains(h, "echo: "+typed+"\n\n# Guia da Luna") || !strings.Contains(h, "/dados/plugins/<id>/") {
		t.Fatal("the agent did not get the guide")
	}
	if got := f.sessions.withGuide("sem o comando", "sem o comando"); got != "sem o comando" {
		t.Fatalf("guide sent unasked: %q", got)
	}
}
