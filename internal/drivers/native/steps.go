package native

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/drivers"
)

const maxSteps = 30

// stepsTool lets the agent show the plan it is implementing, step by step. Each
// call replaces the list on screen.
func stepsTool(emit func(drivers.Event)) agent.Tool {
	return agent.Tool{
		Name:        "update_plan",
		Description: "Show the user the steps you are implementing and their progress. Send the whole list each time: mark a step in_progress when you start it and completed when it is done.",
		Schema:      json.RawMessage(`{"type":"object","properties":{"steps":{"type":"array","items":{"type":"object","properties":{"content":{"type":"string"},"status":{"type":"string","enum":["pending","in_progress","completed"]}},"required":["content","status"],"additionalProperties":false}}},"required":["steps"],"additionalProperties":false}`),
		Run: func(_ context.Context, arguments json.RawMessage) (string, error) {
			var input struct {
				Steps []core.PlanEntry `json:"steps"`
			}
			if err := json.Unmarshal(arguments, &input); err != nil {
				return "", err
			}
			if len(input.Steps) == 0 || len(input.Steps) > maxSteps {
				return "", errors.New("send between 1 and 30 steps")
			}
			for _, step := range input.Steps {
				switch step.Status {
				case "pending", "in_progress", "completed":
				default:
					return "", errors.New("status must be pending, in_progress or completed")
				}
				if strings.TrimSpace(step.Content) == "" {
					return "", errors.New("every step needs a content")
				}
			}
			emit(drivers.Plan{Entries: input.Steps})
			return "ok", nil
		},
	}
}
