package services

import (
	"os"
	"path/filepath"
	"testing"

	"luna/internal/core"
)

func TestUsageIsReadFromEachCLI(t *testing.T) {
	f := newFixture(t, "true")
	paths := NewPaths(f.sessions.store)
	dir := t.TempDir()
	t.Setenv("PATH", "/usr/bin:/bin")
	t.Setenv("HOME", dir) // no CLI of this machine is found
	install := func(program, script string) {
		t.Helper()
		path := filepath.Join(dir, program)
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := paths.Choose(program, path); err != nil {
			t.Fatal(err)
		}
	}
	ask := func(program string) core.Usage {
		t.Helper()
		u, err := paths.Usage(program)
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("%s: %+v tokens=%+v", program, u, u.Tokens)
		return u
	}

	install(ProgramClaude, `cat >/dev/null &
echo '{"type":"system"}'
echo '{"type":"control_response","response":{"subtype":"success","request_id":"init","response":{}}}'
echo '{"type":"control_response","response":{"subtype":"success","request_id":"usage","response":{"subscription_type":"pro","rate_limits":{"five_hour":{"utilization":48,"resets_at":"2026-12-24T20:50:00+00:00"},"seven_day":{"utilization":32,"resets_at":null},"seven_day_opus":null}}}}'
sleep 30
`)
	install(ProgramCodex, `echo '{"id":1,"result":{}}'
echo '{"id":2,"result":{"rateLimits":{"primary":{"usedPercent":20,"windowDurationMins":300,"resetsAt":1798145794},"secondary":null,"planType":"plus"}}}'
`)
	install(ProgramOpenCode, `if [ "$3" = 0 ]; then n=1; else n=10; fi
echo "{\"tokens\":{\"input\":$n,\"output\":$n,\"reasoning\":$n,\"cache\":{\"read\":999}}}"
`)

	claude := ask(ProgramClaude)
	if claude.Plan != "pro" || len(claude.Windows) != 2 || claude.Windows[0] != (core.UsageWindow{Minutes: 300, Percent: 48, ResetsAt: 1798145400}) || claude.Windows[1].ResetsAt != 0 {
		t.Fatalf("claude %+v", claude)
	}
	codex := ask(ProgramCodex)
	if codex.Plan != "plus" || len(codex.Windows) != 1 || codex.Windows[0].Percent != 20 {
		t.Fatalf("codex %+v", codex)
	}
	if o := ask(ProgramOpenCode); o.Tokens == nil || *o.Tokens != (core.TokenUsage{Today: 3, Week: 30}) {
		t.Fatalf("opencode %+v", o)
	}

	// Logged out and broken are told apart.
	install(ProgramClaude, `[ "$1" = auth ] && echo '{"loggedIn":false}'; exit 1`)
	if u := ask(ProgramClaude); u.Error != usageLogin {
		t.Fatalf("logged out: %+v", u)
	}
	install(ProgramCodex, `[ "$1" = login ] && exit 0; echo '{"id":2,"error":{"message":"boom"}}'`)
	if u := ask(ProgramCodex); u.Error != usageFailed {
		t.Fatalf("broken: %+v", u)
	}

	if got := paths.Reporters(); len(got) != 3 {
		t.Fatalf("installed %v", got)
	}
	if _, err := paths.Usage("sh"); err != core.ErrNotFound {
		t.Fatalf("an unknown program: %v", err)
	}
}
