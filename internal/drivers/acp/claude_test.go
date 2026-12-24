package acp

import (
	"slices"
	"testing"
)

func TestClaudeEnvUsesOnlyTheGivenKey(t *testing.T) {
	got := ClaudeEnv([]string{"HOME=/h", "ANTHROPIC_API_KEY=other", "CLAUDE_CODE_OAUTH_TOKEN=sub",
		"ANTHROPIC_AUTH_TOKEN=t"}, "/bin/claude", "mine")
	want := []string{"HOME=/h", "ANTHROPIC_API_KEY=mine", "CLAUDE_CODE_EXECUTABLE=/bin/claude",
		"CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1"}
	if !slices.Equal(got, want) {
		t.Fatalf("got %q", got)
	}
}
