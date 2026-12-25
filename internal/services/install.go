package services

import (
	"os"

	"luna/internal/core"
)

// InstallInfo describes how to install a CLI or adapter without root.
// Command is empty when only a download/docs link is available.
type InstallInfo struct {
	Program string `json:"program"`
	Command string `json:"command"`
	URL     string `json:"url"`
}

// installs is the allowlist of fixed user-space install commands.
// The frontend only sends the program ID, never a shell command.
var installs = []InstallInfo{
	{
		Program: ProgramClaude,
		Command: `curl -fsSL https://claude.ai/install.sh | bash`,
		URL:     "https://docs.anthropic.com/en/docs/claude-code/overview",
	},
	{
		Program: ProgramAdapter,
		Command: `npm install -g --prefix "$HOME/.local" @agentclientprotocol/claude-agent-acp`,
		URL:     "https://github.com/agentclientprotocol/claude-agent-acp/releases",
	},
	{
		Program: ProgramCodex,
		Command: `npm install -g --prefix "$HOME/.local" @openai/codex`,
		URL:     "https://github.com/openai/codex",
	},
	{
		Program: ProgramCodexAdapter,
		Command: `npm install -g --prefix "$HOME/.local" --ignore-scripts --omit=optional @agentclientprotocol/codex-acp`,
		URL:     "https://github.com/agentclientprotocol/codex-acp",
	},
	{
		Program: ProgramOpenCode,
		Command: `curl -fsSL https://opencode.ai/install | bash`,
		URL:     "https://opencode.ai",
	},
	{
		Program: ProgramAntigravity,
		URL:     "https://antigravity.google",
	},
}

// InstallCommands returns the allowlisted install commands and links.
func InstallCommands() []InstallInfo {
	out := make([]InstallInfo, len(installs))
	copy(out, installs)
	return out
}

func installSpec(program string) (InstallInfo, bool) {
	for _, info := range installs {
		if info.Program == program {
			return info, true
		}
	}
	return InstallInfo{}, false
}

// StartInstall runs the allowlisted user-space installer for program in the PTY.
func (l *Login) StartInstall(program string, cols, rows uint16) error {
	spec, ok := installSpec(program)
	if !ok || spec.Command == "" {
		return core.ErrNotFound
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	shell := "/bin/sh"
	return l.start(shell, []string{"-c", spec.Command}, []string{"PATH=" + enrichedPath(home)}, cols, rows)
}
