package acp

import "strings"

// credentials the adapter must not take from Luna's own environment: the
// conversation uses the login the user made in the claude CLI
// (specs/regras-de-negocio.md, rules 13 and 14).
var credentials = []string{"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"}

// ClaudeEnv builds the environment of the Claude adapter from base, pointing it
// at the installed claude.
func ClaudeEnv(base []string, claudePath string) []string {
	env := make([]string, 0, len(base)+1)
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
	return append(env, "CLAUDE_CODE_EXECUTABLE="+claudePath)
}

// ClaudeMode is the adapter's permission mode for the user's choice.
func ClaudeMode(allowAll bool) string {
	if allowAll {
		return "bypassPermissions"
	}
	return "default"
}

// ClaudeCLIArgs set the same choice in the claude terminal.
func ClaudeCLIArgs(allowAll bool) []string {
	if allowAll {
		return []string{"--dangerously-skip-permissions"}
	}
	return []string{"--permission-mode", "default"}
}
