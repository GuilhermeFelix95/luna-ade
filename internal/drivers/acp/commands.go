package acp

import (
	"context"
	"strings"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/core"
)

func (c *conversation) setCommands(available []sdk.AvailableCommand) {
	commands := make([]core.Command, 0, len(available))
	seen := map[string]bool{}
	for _, a := range available {
		// codex-acp publishes its skills as "$name"; the rest are slash commands.
		name, skill := strings.CutPrefix(a.Name, "$")
		call := "/" + name
		if skill {
			call = a.Name
		}
		if !seen[name] {
			seen[name] = true
			commands = append(commands, core.Command{Name: name, Description: a.Description, Call: call})
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.commands = commands
	c.listing.Do(func() { close(c.listed) })
}

// Commands implements drivers.Conversation. The agent publishes them after the
// conversation opens, so the first call may wait.
func (c *conversation) Commands(ctx context.Context) []core.Command {
	select {
	case <-c.listed:
	case <-c.stopped:
	case <-ctx.Done():
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.commands
}
