package native

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"luna/internal/agent"
)

func TestPlanningBlocksEditsBeforePlan(t *testing.T) {
	gate := newPlanningGate(true, true, nil, "alterar")
	invoked := false
	step := 0
	p := providerFunc(func(_ context.Context, m []agent.Message, _ []agent.Tool) (agent.Message, error) {
		step++
		if step == 1 {
			return agent.Message{Calls: []agent.Call{{ID: "first", Name: "write_file", Arguments: json.RawMessage(`{}`)}}}, nil
		}
		if step == 2 {
			if !strings.Contains(m[len(m)-1].Text, "Modo Planejamento") {
				t.Error("missing planning denial")
			}
			return agent.Message{Text: "```luna-plan-summary\n### Plano\nAlterar\n```", Calls: []agent.Call{{ID: "second", Name: "write_file", Arguments: json.RawMessage(`{}`)}}}, nil
		}
		return agent.Message{Text: "done"}, nil
	})
	e := agent.Engine{Provider: p, MaxSteps: 4, Guard: gate.allow, AfterResponse: gate.after, Tools: []agent.Tool{{Name: "write_file", Run: func(context.Context, json.RawMessage) (string, error) { invoked = true; return "done", nil }}}}
	_, err := e.Run(context.Background(), nil, "alterar")
	if err != nil || !invoked || step != 3 {
		t.Fatalf("err=%v invoked=%v steps=%d", err, invoked, step)
	}
}
func TestPlanningManualStopsBeforeAction(t *testing.T) {
	gate := newPlanningGate(true, false, nil, "alterar")
	invoked := false
	p := providerFunc(func(context.Context, []agent.Message, []agent.Tool) (agent.Message, error) {
		return agent.Message{Text: "```luna-plan-summary\nPlano\n```", Calls: []agent.Call{{ID: "x", Name: "write_file", Arguments: json.RawMessage(`{}`)}}}, nil
	})
	e := agent.Engine{Provider: p, MaxSteps: 2, Guard: gate.allow, AfterResponse: gate.after, Tools: []agent.Tool{{Name: "write_file", Run: func(context.Context, json.RawMessage) (string, error) { invoked = true; return "", nil }}}}
	messages, err := e.Run(context.Background(), nil, "alterar")
	if err != nil || invoked || messages[len(messages)-1].Role != "tool" {
		t.Fatalf("err=%v invoked=%v messages=%+v", err, invoked, messages)
	}
	history := []agent.Message{{Role: "assistant", Text: "```luna-plan-summary\nPlano\n```"}}
	if ok, _ := newPlanningGate(true, false, history, "pode implementar").allow(agent.Call{Name: "write_file"}, agent.Tool{}); !ok {
		t.Fatal("explicit approval denied")
	}
	if ok, _ := newPlanningGate(true, false, history, "não aprovado").allow(agent.Call{Name: "write_file"}, agent.Tool{}); ok {
		t.Fatal("negative answer approved")
	}
}
