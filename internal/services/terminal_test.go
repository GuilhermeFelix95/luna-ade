package services

import (
	"context"
	"strings"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
)

func TestEveryCLIOpensInATerminalSession(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	for _, agent := range []string{core.AgentClaudeTerminal, core.AgentCodexTerminal,
		core.AgentOpenCodeTerminal, core.AgentAntigravityTerminal} {
		f.sessions.agents.CLIs = map[string]drivers.Driver{
			agent: terminal.Driver{Path: "/bin/sh", Args: []string{"-c", "echo cli:" + agent}},
		}
		v, err := f.sessions.Create(p.ID, agent, agent, true, false)
		if err != nil {
			t.Fatalf("%s: %v", agent, err)
		}
		// A terminal follows the CLI's own permissions.
		if v.AllowAll || v.Status != core.StatusStarting {
			t.Fatalf("%s: %+v", agent, v)
		}
		if err := f.sessions.Start(context.Background(), v.ID, 80, 24); err != nil {
			t.Fatalf("%s: %v", agent, err)
		}
		eventually(t, agent, func() bool { return strings.Contains(f.rec.text(v.ID), "cli:"+agent) })
		t.Logf("%s ran", agent)
	}
}
