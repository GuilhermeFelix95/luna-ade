package agent

import (
	"context"
	"encoding/json"
	"testing"
)

type providerFunc func(context.Context, []Message, []Tool) (Message, error)

func (f providerFunc) Complete(c context.Context, m []Message, t []Tool) (Message, error) {
	return f(c, m, t)
}

type approverFunc func(context.Context, Call) (bool, error)

func (f approverFunc) Approve(c context.Context, call Call) (bool, error) { return f(c, call) }
func TestApprovalDenialPreventsToolExecution(t *testing.T) {
	invoked := false
	calls := 0
	e := Engine{MaxSteps: 2, Provider: providerFunc(func(_ context.Context, m []Message, _ []Tool) (Message, error) {
		calls++
		if calls == 1 {
			return Message{Calls: []Call{{ID: "1", Name: "write", Arguments: json.RawMessage(`{}`)}}}, nil
		}
		if got := m[len(m)-1].Text; got != "Permission denied" {
			t.Fatalf("tool result: %s", got)
		}
		return Message{Text: "done"}, nil
	}), Approver: approverFunc(func(context.Context, Call) (bool, error) { return false, nil }), Tools: []Tool{{Name: "write", RequiresApproval: true, Run: func(context.Context, json.RawMessage) (string, error) { invoked = true; return "", nil }}}}
	_, err := e.Run(context.Background(), nil, "change file")
	if err != nil || invoked {
		t.Fatalf("err=%v invoked=%v", err, invoked)
	}
}
func TestMissingApproverFailsClosed(t *testing.T) {
	e := Engine{MaxSteps: 1, Provider: providerFunc(func(context.Context, []Message, []Tool) (Message, error) {
		return Message{Calls: []Call{{Name: "write", Arguments: json.RawMessage(`{}`)}}}, nil
	}), Tools: []Tool{{Name: "write", RequiresApproval: true, Run: func(context.Context, json.RawMessage) (string, error) {
		t.Fatal("executed without permission")
		return "", nil
	}}}}
	if _, err := e.Run(context.Background(), nil, "write"); err == nil {
		t.Fatal("expected approval error")
	}
}
