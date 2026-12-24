package acp

import (
	"slices"
	"testing"
)

func TestClaudeEnvDropsOtherCredentials(t *testing.T) {
	got := ClaudeEnv([]string{"HOME=/h", "ANTHROPIC_API_KEY=other", "CLAUDE_CODE_OAUTH_TOKEN=sub",
		"ANTHROPIC_AUTH_TOKEN=t"}, "/bin/claude")
	want := []string{"HOME=/h", "CLAUDE_CODE_EXECUTABLE=/bin/claude"}
	if !slices.Equal(got, want) {
		t.Fatalf("got %q", got)
	}
}
