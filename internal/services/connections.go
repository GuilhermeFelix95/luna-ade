package services

import (
	"context"
	"encoding/json"
	"os/exec"
	"strings"
	"sync"
	"time"

	"luna/internal/proctree"
)

// Connection states of an agent CLI.
const (
	Connected    = "connected"
	Disconnected = "disconnected"
	Missing      = "missing"
)

const statusTimeout = 10 * time.Second

// Connections says which CLIs have a login of their own. It only asks each
// CLI: Luna never opens their credentials.
type Connections struct {
	Claude   string `json:"claude"`
	Codex    string `json:"codex"`
	OpenCode string `json:"openCode"`

	Antigravity string `json:"antigravity"`
}

// Connections asks the CLIs at once, as each takes a while to start.
func (p *Paths) Connections() Connections {
	var c Connections
	var wg sync.WaitGroup
	wg.Go(func() { c.Claude = p.connection(ProgramClaude, claudeLoggedIn, "auth", "status") })
	wg.Go(func() { c.Codex = p.connection(ProgramCodex, succeeded, "login", "status") })
	// --standalone: no background service is left running.
	wg.Go(func() { c.OpenCode = p.connection(ProgramOpenCode, openCodeLoggedIn, "auth", "list", "--standalone") })
	wg.Go(func() { c.Antigravity = p.connection(ProgramAntigravity, succeeded, "login", "--status") })
	wg.Wait()
	return c
}

func (p *Paths) connection(program string, loggedIn func([]byte, error) bool, args ...string) string {
	path, err := p.Find(program)
	if err != nil {
		return Missing
	}
	ctx, cancel := context.WithTimeout(context.Background(), statusTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.WaitDelay = time.Second // a child may keep the output open
	proctree.Contain(cmd)       // a CLI that hangs may have started a server
	if out, err := cmd.Output(); loggedIn(out, err) {
		return Connected
	}
	return Disconnected
}

func succeeded(_ []byte, err error) bool { return err == nil }

// claude answers with JSON; only the flag is read, not the account.
func claudeLoggedIn(out []byte, _ error) bool {
	var status struct {
		LoggedIn bool `json:"loggedIn"`
	}
	return json.Unmarshal(out, &status) == nil && status.LoggedIn
}

// opencode succeeds either way.
func openCodeLoggedIn(out []byte, err error) bool {
	return err == nil && !strings.Contains(string(out), "No authenticated integrations")
}
