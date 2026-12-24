package acp

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func TestCodexEnv(t *testing.T) {
	got := CodexEnv([]string{"HOME=/h", "CODEX_CONFIG={}", "INITIAL_AGENT_MODE=agent-full-access"},
		"/bin/codex", CodexMode(false))
	want := []string{"HOME=/h", "CODEX_PATH=/bin/codex", "INITIAL_AGENT_MODE=read-only", "NO_BROWSER=1"}
	if !slices.Equal(got, want) {
		t.Fatalf("got %q", got)
	}
}

func TestOpenCodeAsksUnlessToldOtherwise(t *testing.T) {
	for allowAll, first := range map[bool]string{false: "ask", true: "allow"} {
		env := OpenCodeEnv([]string{"OPENCODE_CONFIG_CONTENT={}"}, allowAll)
		content, ok := strings.CutPrefix(env[0], "OPENCODE_CONFIG_CONTENT=")
		var config struct {
			Permissions []rule
			Agents      map[string]struct{ Permissions []rule }
		}
		if !ok || json.Unmarshal([]byte(content), &config) != nil {
			t.Fatalf("env %q", env)
		}
		for _, rules := range [][]rule{config.Permissions, config.Agents["build"].Permissions} {
			if rules[0] != (rule{"*", "*", first}) {
				t.Errorf("allowAll %v: %v", allowAll, rules)
			}
		}
		if !slices.Contains(env, "OPENCODE_DISABLE_PROJECT_CONFIG=1") {
			t.Error("project configuration not ignored")
		}
	}
}
