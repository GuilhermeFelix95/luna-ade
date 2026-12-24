package usage

import (
	"context"
	"encoding/json"

	"luna/internal/core"
)

type codexWindow struct {
	UsedPercent        float64 `json:"usedPercent"`
	WindowDurationMins int     `json:"windowDurationMins"`
	ResetsAt           int64   `json:"resetsAt"`
}

// Codex asks the codex app server for the account's rate limits.
func Codex(ctx context.Context, c Command) (core.Usage, error) {
	var u core.Usage
	err := c.ask(ctx, []string{"app-server"}, []any{
		map[string]any{"id": 1, "method": "initialize",
			"params": map[string]any{"clientInfo": map[string]any{"name": "luna", "version": "0"}}},
		map[string]any{"method": "initialized"},
		map[string]any{"id": 2, "method": "account/rateLimits/read"},
	}, func(line []byte) (bool, error) {
		var m struct {
			ID     int `json:"id"`
			Result *struct {
				RateLimits struct {
					Primary   *codexWindow `json:"primary"`
					Secondary *codexWindow `json:"secondary"`
					PlanType  string       `json:"planType"`
				} `json:"rateLimits"`
			} `json:"result"`
		}
		if json.Unmarshal(line, &m) != nil || m.ID != 2 {
			return false, nil
		}
		if m.Result == nil {
			return false, errNoAnswer
		}
		limits := m.Result.RateLimits
		u.Plan = limits.PlanType
		for _, w := range []*codexWindow{limits.Primary, limits.Secondary} {
			if w != nil {
				u.Windows = append(u.Windows,
					core.UsageWindow{Minutes: w.WindowDurationMins, Percent: w.UsedPercent, ResetsAt: w.ResetsAt})
			}
		}
		if len(u.Windows) == 0 {
			return false, errNoAnswer
		}
		return true, nil
	})
	return u, err
}
