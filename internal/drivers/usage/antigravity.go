package usage

import (
	"context"
	"encoding/json"
	"time"

	"luna/internal/core"
)

// minutes of each limit window the CLI reports.
var antigravityWindows = map[string]int{"5h": 5 * 60, "weekly": 7 * 24 * 60}

// Antigravity reads the CLI's own quota command, which spends no tokens. Each
// group of models has its limits.
func Antigravity(ctx context.Context, c Command) (core.Usage, error) {
	out, err := c.command(ctx, "usage", "--json").Output()
	if err != nil {
		return core.Usage{}, err
	}
	return parseAntigravity(out)
}

func parseAntigravity(out []byte) (core.Usage, error) {
	var reply struct {
		Command struct {
			Data struct {
				Groups []struct {
					Name    string `json:"name"`
					Buckets []struct {
						Window    string    `json:"window"`
						Disabled  bool      `json:"disabled"`
						Remaining *float64  `json:"remaining_fraction"`
						Reset     time.Time `json:"reset_time"`
					} `json:"buckets"`
				} `json:"groups"`
			} `json:"data"`
		} `json:"command"`
	}
	var u core.Usage
	if json.Unmarshal(out, &reply) != nil {
		return u, errNoAnswer
	}
	for _, g := range reply.Command.Data.Groups {
		for _, b := range g.Buckets {
			minutes := antigravityWindows[b.Window]
			if b.Disabled || b.Remaining == nil || minutes == 0 {
				continue
			}
			w := core.UsageWindow{Group: g.Name, Minutes: minutes, Percent: (1 - *b.Remaining) * 100}
			if !b.Reset.IsZero() {
				w.ResetsAt = b.Reset.Unix()
			}
			u.Windows = append(u.Windows, w)
		}
	}
	if len(u.Windows) == 0 {
		return u, errNoAnswer
	}
	return u, nil
}
