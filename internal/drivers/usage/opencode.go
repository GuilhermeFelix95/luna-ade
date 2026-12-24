package usage

import (
	"context"
	"encoding/json"
	"strconv"

	"luna/internal/core"
)

// OpenCode reports no limit: its own statistics count tokens on this computer.
func OpenCode(ctx context.Context, c Command) (core.Usage, error) {
	var tokens core.TokenUsage
	// 0 days means today.
	for days, total := range map[int]*int64{0: &tokens.Today, 7: &tokens.Week} {
		// --standalone: no background service is left running.
		out, err := c.command(ctx, "stats", "--days", strconv.Itoa(days), "--json", "--standalone").Output()
		if err != nil {
			return core.Usage{}, err
		}
		var stats struct {
			Tokens *struct{ Input, Output, Reasoning int64 } `json:"tokens"`
		}
		if json.Unmarshal(out, &stats) != nil || stats.Tokens == nil {
			return core.Usage{}, errNoAnswer
		}
		*total = stats.Tokens.Input + stats.Tokens.Output + stats.Tokens.Reasoning
	}
	return core.Usage{Tokens: &tokens}, nil
}
