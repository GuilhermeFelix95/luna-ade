package acp

import "strings"

// ClaudeArgs make the adapter refuse any turn a claude.ai subscription would
// pay for (specs/regras-de-negocio.md, rules 13 and 14).
var ClaudeArgs = []string{"--hide-claude-auth"}

// credentials the adapter must not take from Luna's own environment.
var credentials = []string{"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"}

// ClaudeEnv builds the environment of the Claude adapter from base.
func ClaudeEnv(base []string, claudePath, apiKey string) []string {
	env := make([]string, 0, len(base)+3)
next:
	for _, v := range base {
		name, _, _ := strings.Cut(v, "=")
		for _, c := range credentials {
			if name == c {
				continue next
			}
		}
		env = append(env, v)
	}
	return append(env,
		"ANTHROPIC_API_KEY="+apiKey,
		"CLAUDE_CODE_EXECUTABLE="+claudePath,
		// Keeps the key out of the commands the agent runs.
		"CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1",
	)
}
