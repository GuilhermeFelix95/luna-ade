package core

import (
	"errors"
	"strings"
)

const maxSteps = 30

// CheckSteps refuses a list of plan steps an agent sent that cannot be shown.
func CheckSteps(steps []PlanEntry) error {
	if len(steps) == 0 || len(steps) > maxSteps {
		return errors.New("send between 1 and 30 steps")
	}
	for _, step := range steps {
		switch step.Status {
		case "pending", "in_progress", "completed":
		default:
			return errors.New("status must be pending, in_progress or completed")
		}
		if strings.TrimSpace(step.Content) == "" {
			return errors.New("every step needs a content")
		}
	}
	return nil
}
