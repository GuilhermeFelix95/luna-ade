package usage

import (
	"context"
	"encoding/json"
	"time"

	"luna/internal/core"
)

// claudeArgs keep the run to the control messages: no session saved, no MCP
// server or hook of the user's settings started.
var claudeArgs = []string{"-p", "--input-format", "stream-json", "--output-format", "stream-json",
	"--verbose", "--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""}

type claudeWindow struct {
	Utilization *float64 `json:"utilization"`
	ResetsAt    string   `json:"resets_at"`
}

// Claude sends the control request behind /usage. It is experimental in claude,
// so an answer in another shape counts as a failure.
func Claude(ctx context.Context, c Command) (core.Usage, error) {
	control := func(id string, request map[string]any) any {
		return map[string]any{"type": "control_request", "request_id": id, "request": request}
	}
	var u core.Usage
	err := c.ask(ctx, claudeArgs, []any{
		control("init", map[string]any{"subtype": "initialize"}),
		control("usage", map[string]any{"subtype": "get_usage", "skip_behaviors": true}),
	}, func(line []byte) (bool, error) {
		var m struct {
			Response struct {
				Subtype   string `json:"subtype"`
				RequestID string `json:"request_id"`
				Response  struct {
					Plan   string `json:"subscription_type"`
					Limits *struct {
						FiveHour *claudeWindow `json:"five_hour"`
						SevenDay *claudeWindow `json:"seven_day"`
					} `json:"rate_limits"`
				} `json:"response"`
			} `json:"response"`
		}
		if json.Unmarshal(line, &m) != nil || m.Response.RequestID != "usage" {
			return false, nil
		}
		answer := m.Response.Response
		if m.Response.Subtype != "success" || answer.Limits == nil {
			return false, errNoAnswer
		}
		u.Plan = answer.Plan
		for _, w := range []struct {
			minutes int
			window  *claudeWindow
		}{{300, answer.Limits.FiveHour}, {7 * 24 * 60, answer.Limits.SevenDay}} {
			if w.window == nil || w.window.Utilization == nil {
				continue
			}
			window := core.UsageWindow{Minutes: w.minutes, Percent: *w.window.Utilization}
			if at, err := time.Parse(time.RFC3339, w.window.ResetsAt); err == nil {
				window.ResetsAt = at.Unix()
			}
			u.Windows = append(u.Windows, window)
		}
		if len(u.Windows) == 0 {
			return false, errNoAnswer
		}
		return true, nil
	})
	return u, err
}
