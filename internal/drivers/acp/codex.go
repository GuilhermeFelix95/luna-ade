package acp

import "strings"

// CodexMode is the adapter's mode for the user's choice. Left alone it may
// approve by itself. In read-only, writing or leaving the sandbox asks.
func CodexMode(allowAll bool) string {
	if allowAll {
		return "agent-full-access"
	}
	return "read-only"
}

// CodexEnv points the adapter at the installed codex, whose login it uses.
func CodexEnv(base []string, codexPath, mode string) []string {
	return with(base,
		"CODEX_PATH="+codexPath,
		"INITIAL_AGENT_MODE="+mode,
		"NO_BROWSER=1", // signing in is done with `codex login`
		"CODEX_CONFIG=",
		"CODEX_ACP_EXTERNAL_SANDBOX=",
	)
}

// with returns base with the given NAME=value pairs replacing its own. An empty
// value removes the variable.
func with(base []string, set ...string) []string {
	names := map[string]bool{}
	for _, v := range set {
		name, _, _ := strings.Cut(v, "=")
		names[name] = true
	}
	env := make([]string, 0, len(base)+len(set))
	for _, v := range base {
		if name, _, _ := strings.Cut(v, "="); !names[name] {
			env = append(env, v)
		}
	}
	for _, v := range set {
		if !strings.HasSuffix(v, "=") {
			env = append(env, v)
		}
	}
	return env
}
