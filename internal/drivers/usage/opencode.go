package usage

import (
	"context"
	"encoding/json"
	"strconv"
	"sync"

	"luna/internal/core"
)

// OpenCode reports no limit: its own statistics count tokens on this computer.
func OpenCode(ctx context.Context, c Command) (core.Usage, error) {
	var tokens core.TokenUsage
	queries := []struct {
		days  int
		total *int64
	}{
		{0, &tokens.Today},
		{7, &tokens.Week},
	}
	errs := make([]error, len(queries))
	var wg sync.WaitGroup
	for i, q := range queries {
		wg.Add(1)
		go func(idx, days int, total *int64) {
			defer wg.Done()
			// --standalone: no background service is left running.
			out, err := c.command(ctx, "stats", "--days", strconv.Itoa(days), "--json", "--standalone").Output()
			if err != nil {
				errs[idx] = err
				return
			}
			var stats struct {
				Tokens *struct{ Input, Output, Reasoning int64 } `json:"tokens"`
			}
			if json.Unmarshal(out, &stats) != nil || stats.Tokens == nil {
				errs[idx] = errNoAnswer
				return
			}
			*total = stats.Tokens.Input + stats.Tokens.Output + stats.Tokens.Reasoning
		}(i, q.days, q.total)
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			return core.Usage{}, err
		}
	}
	return core.Usage{Tokens: &tokens}, nil
}
