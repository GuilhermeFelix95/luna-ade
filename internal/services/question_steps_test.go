package services

import (
	"strings"
	"testing"
)

// With Planejamento on, every message asks for the live list of steps.
func TestPlanningAsksForTheStepsOfTheImplementation(t *testing.T) {
	for name, text := range map[string]string{"guide": questionGuide, "mcp": questionReminderMCP, "block": questionReminderBlock} {
		t.Logf("%s: %d bytes", name, len(text))
		if !strings.Contains(text, "TaskCreate") || !strings.Contains(text, "update_plan") {
			t.Errorf("%s does not ask for the steps", name)
		}
	}
}
