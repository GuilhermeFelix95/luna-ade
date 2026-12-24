package acp

import "encoding/json"

// OpenCodeArgs start OpenCode as an ACP agent.
var OpenCodeArgs = []string{"acp"}

type rule struct {
	Action   string `json:"action"`
	Resource string `json:"resource"`
	Effect   string `json:"effect"`
}

// openCodeAgents are the built-in agents. Rules of an agent win over general
// ones, so the user's choice is set on each of them too.
var openCodeAgents = []string{"build", "plan", "general", "explore"}

// openCodeConfig is loaded after the user's own configuration. The last rule
// that matches wins.
func openCodeConfig(allowAll bool, providers []string) string {
	rules := []rule{{"*", "*", "allow"}}
	if !allowAll {
		rules = []rule{
			{"*", "*", "ask"},
			{"read", "*", "allow"},
			{"read", "*.env", "ask"},
			{"read", "*.env.*", "ask"},
			{"glob", "*", "allow"},
			{"grep", "*", "allow"},
		}
	}
	agents := map[string]any{}
	for _, name := range openCodeAgents {
		agents[name] = map[string]any{"permissions": rules}
	}
	settings := map[string]any{"default_agent": "build", "permissions": rules, "agents": agents}
	if len(providers) > 0 {
		settings["enabled_providers"] = providers
	}
	config, _ := json.Marshal(settings) // cannot fail: only strings
	return string(config)
}

// OpenCodeEnv sets the permissions, which OpenCode otherwise grants by default,
// and keeps the models to the providers the user declared.
// The project's configuration is ignored: the agent can write it.
func OpenCodeEnv(base []string, allowAll bool) []string {
	return with(base,
		"OPENCODE_CONFIG_CONTENT="+openCodeConfig(allowAll, openCodeProviders(base)),
		"OPENCODE_DISABLE_PROJECT_CONFIG=1",
		"OPENCODE_CONFIG_PROJECT_DISABLE=1",
		// Without a free inotify instance its watcher keeps a conversation from
		// ever opening. The agent reads files from disk either way.
		"OPENCODE_DISABLE_FILEWATCHER=1",
	)
}
