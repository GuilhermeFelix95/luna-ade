package native

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"luna/internal/agent"
)

func TestPlanningBlocksEditsBeforePlan(t *testing.T) {
	gate := newPlanningGate(true, true, false, nil, "alterar")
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
func TestPlanningRequiresAskQuestionBeforeEdits(t *testing.T) {
	gate := newPlanningGate(true, true, true, nil, "alterar")
	asked, invoked := false, false
	step := 0
	p := providerFunc(func(_ context.Context, m []agent.Message, _ []agent.Tool) (agent.Message, error) {
		step++
		switch step {
		case 1:
			return agent.Message{Text: "```luna-plan-summary\n### Plano\nAlterar\n```", Calls: []agent.Call{{ID: "w1", Name: "write_file", Arguments: json.RawMessage(`{}`)}}}, nil
		case 2:
			if !strings.Contains(m[len(m)-1].Text, "ask_question") {
				t.Errorf("expected ask_question denial, got %q", m[len(m)-1].Text)
			}
			return agent.Message{Calls: []agent.Call{{ID: "q1", Name: "ask_question", Arguments: json.RawMessage(`{}`)}}}, nil
		case 3:
			return agent.Message{Text: "```luna-plan-summary\n### Plano\nAlterar\n```", Calls: []agent.Call{{ID: "w2", Name: "write_file", Arguments: json.RawMessage(`{}`)}}}, nil
		default:
			return agent.Message{Text: "done"}, nil
		}
	})
	e := agent.Engine{Provider: p, MaxSteps: 5, Guard: gate.allow, AfterResponse: gate.after, Tools: []agent.Tool{
		{Name: "ask_question", Run: func(context.Context, json.RawMessage) (string, error) { asked = true; return "Q1: A", nil }},
		{Name: "write_file", Run: func(context.Context, json.RawMessage) (string, error) { invoked = true; return "done", nil }},
	}}
	_, err := e.Run(context.Background(), nil, "alterar")
	if err != nil || !asked || !invoked || step != 4 {
		t.Fatalf("err=%v asked=%v invoked=%v steps=%d", err, asked, invoked, step)
	}
}
func TestPlanningManualStopsBeforeAction(t *testing.T) {
	gate := newPlanningGate(true, false, false, nil, "alterar")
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
	if ok, _ := newPlanningGate(true, false, true, history, "pode implementar").allow(agent.Call{Name: "write_file"}, agent.Tool{}); !ok {
		t.Fatal("explicit approval denied")
	}
	if ok, _ := newPlanningGate(true, false, true, history, "não aprovado").allow(agent.Call{Name: "write_file"}, agent.Tool{}); ok {
		t.Fatal("negative answer approved")
	}
}

func TestPlanningGateBlocksPluginTools(t *testing.T) {
	gate := &planningGate{active: true, hasAskTool: true}
	if ok, _ := gate.allow(agent.Call{Name: "plugin__ext__echo_tool"}, agent.Tool{}); ok {
		t.Fatal("plugin tool was allowed before ask_question")
	}
}
