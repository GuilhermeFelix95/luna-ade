package acp

// AntigravityArgs start the Antigravity CLI as an ACP agent. Asked to allow all,
// it is the CLI that stops asking: its "auto" mode still asks before some actions.
func AntigravityArgs(allowAll bool) []string {
	if allowAll {
		return []string{"acp", "--dangerously-skip-permissions"}
	}
	return []string{"acp"}
}

// AntigravityMode is the mode that asks before edits and commands.
const AntigravityMode = "default"

// AntigravityEnv keeps the account the user signed in with: a key left in the
// environment would change who pays (specs/regras-de-negocio.md, rule 14).
func AntigravityEnv(base []string) []string {
	return with(base, "GEMINI_API_KEY=", "GOOGLE_API_KEY=")
}
