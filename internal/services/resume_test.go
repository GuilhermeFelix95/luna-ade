package services

import (
	"context"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
)

func TestATerminalSessionReturnsToItsConversation(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	home := t.TempDir()
	f.sessions.Home = home
	t.Setenv("CLAUDE_CONFIG_DIR", "")
	t.Setenv("CODEX_HOME", "")
	// A CLI that says how it was called, then runs what the test left for it.
	then := filepath.Join(home, "then.sh")
	cli := filepath.Join(home, "cli")
	script := "#!/bin/sh\necho \"args:[$*]\"\n[ -f " + then + " ] && . " + then + "\nexit 0\n"
	if err := os.WriteFile(cli, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	drivers := map[string]drivers.Driver{}
	for _, agent := range []string{core.AgentClaudeTerminal, core.AgentCodexTerminal,
		core.AgentOpenCodeTerminal, core.AgentAntigravityTerminal} {
		drivers[agent] = terminal.Driver{Path: cli}
	}
	f.sessions.agents.CLIs = drivers

	seen := map[string]int{}
	args := regexp.MustCompile(`args:\[(.*?)\]`)
	create := func(agent string) core.Session {
		t.Helper()
		v, err := f.sessions.Create(p.ID, agent, agent, false, false)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	run := func(v core.Session) string {
		t.Helper()
		if err := f.sessions.Start(context.Background(), v.ID, 80, 24); err != nil {
			t.Fatal(err)
		}
		seen[v.ID]++
		eventually(t, "the CLI to end", func() bool {
			return f.rec.statusOf(v.ID) == core.StatusExited && len(args.FindAllString(f.rec.text(v.ID), -1)) == seen[v.ID]
		})
		all := args.FindAllStringSubmatch(f.rec.text(v.ID), -1)
		return all[len(all)-1][1]
	}
	leave := func(shell string) {
		t.Helper()
		if err := os.WriteFile(then, []byte(shell), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	claude := create(core.AgentClaudeTerminal)
	first := run(claude)
	id, ok := strings.CutPrefix(first, "--session-id ")
	if !ok || !uuidRef.MatchString(id) || run(claude) != first {
		t.Fatal("claude without a conversation:", first)
	}
	leave("mkdir -p " + home + "/.claude/projects/x && touch " + home + "/.claude/projects/x/" + id + ".jsonl\n")
	run(claude)
	if got := run(claude); got != "--resume "+id {
		t.Fatal("claude:", got)
	}

	leave("")
	openCode := create(core.AgentOpenCodeTerminal)
	first = run(openCode)
	if id, ok := strings.CutPrefix(first, "--standalone --session "); !ok || !openCodeRef.MatchString(id) || run(openCode) != first {
		t.Fatal("opencode:", first)
	}

	// Codex writes a file for the conversation it begins; one begun by another
	// program in the same folder is not this session's.
	const mine, theirs = "01a2a9c3-2917-7c13-9643-f0dca276aa64", "01a2a9c3-2917-7c13-9643-f0dca276aa65"
	rollout := func(id, originator, dir string) string {
		target := home + "/.codex/sessions/2026/12/24/rollout-$$-" + id + ".jsonl"
		tmp := target + ".tmp"
		return "mkdir -p " + home + "/.codex/sessions/2026/12/24 && printf '{\"type\":\"session_meta\",\"payload\":{\"id\":\"" + id +
			"\",\"originator\":\"" + originator + "\",\"cwd\":\"" + dir + "\",\"timestamp\":\"%s\"}}\\n' \"$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)\" > " +
			tmp + " && mv " + tmp + " " + target + "\n"
	}
	codex := create(core.AgentCodexTerminal)
	leave(rollout(mine, "codex-tui", codex.Worktree) + rollout(theirs, "@agentclientprotocol/codex-acp", codex.Worktree))
	if got := run(codex); got != "" {
		t.Fatal("codex, first run:", got)
	}
	leave("")
	if got := run(codex); got != "resume "+mine {
		t.Fatal("codex:", got)
	}

	const conversation = "9545c600-465c-46d2-81e7-7a0caacc7dad"
	agy := create(core.AgentAntigravityTerminal)
	data := home + "/.gemini/antigravity-cli"
	leave("mkdir -p " + data + "/cache " + data + "/conversations && touch " + data + "/conversations/" + conversation +
		".db && printf '{\"" + agy.Worktree + "\":\"" + conversation + "\"}' > " + data + "/cache/last_conversations.json\n")
	run(agy)
	leave("")
	if got := run(agy); got != "--conversation "+conversation {
		t.Fatal("agy:", got)
	}

	// Two Codex in one folder at once: whose conversation it is is unknown, so
	// Codex is asked to list them.
	a, b := create(core.AgentCodexTerminal), create(core.AgentCodexTerminal)
	leave("sleep 1\n" + rollout(mine, "codex-tui", a.Worktree))
	for _, v := range []core.Session{a, b} {
		if err := f.sessions.Start(context.Background(), v.ID, 80, 24); err != nil {
			t.Fatal(err)
		}
		seen[v.ID]++
	}
	for _, v := range []core.Session{a, b} {
		eventually(t, "both to end", func() bool { return f.rec.statusOf(v.ID) == core.StatusExited })
	}
	leave("")
	if got := run(a); got != "resume" {
		t.Fatal("codex, two at once:", got)
	}
}
