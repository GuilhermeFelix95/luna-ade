package agent

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"testing"
	"time"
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

func TestReadOnlyToolsRunInParallelInOrder(t *testing.T) {
	var active atomic.Int32
	var maxActive atomic.Int32
	calls := 0
	run := func(name string) func(context.Context, json.RawMessage) (string, error) {
		return func(context.Context, json.RawMessage) (string, error) {
			cur := active.Add(1)
			for {
				prev := maxActive.Load()
				if cur <= prev || maxActive.CompareAndSwap(prev, cur) {
					break
				}
			}
			time.Sleep(25 * time.Millisecond)
			active.Add(-1)
			return name, nil
		}
	}
	e := Engine{
		MaxSteps: 2,
		Provider: providerFunc(func(_ context.Context, m []Message, _ []Tool) (Message, error) {
			calls++
			if calls == 1 {
				return Message{Calls: []Call{
					{ID: "1", Name: "read_file", Arguments: json.RawMessage(`{}`)},
					{ID: "2", Name: "search_files", Arguments: json.RawMessage(`{}`)},
				}}, nil
			}
			if len(m) < 4 || m[len(m)-2].CallID != "1" || m[len(m)-1].CallID != "2" {
				t.Fatalf("expected deterministic tool order, got %+v", m)
			}
			return Message{Text: "ok"}, nil
		}),
		Tools: []Tool{
			{Name: "read_file", Run: run("r1")},
			{Name: "search_files", Run: run("s1")},
		},
	}
	if _, err := e.Run(context.Background(), nil, "inspect"); err != nil {
		t.Fatal(err)
	}
	if maxActive.Load() < 2 {
		t.Fatalf("expected parallel execution, maxActive=%d", maxActive.Load())
	}
}

func TestEngineDrainSteerInjectsMessageWithoutCancelling(t *testing.T) {
	injected := false
	seenSteer := false
	calls := 0
	e := Engine{
		MaxSteps: 4,
		DrainSteer: func() []Message {
			if !injected {
				injected = true
				return []Message{{Role: "user", Text: "ajuste extra"}}
			}
			return nil
		},
		Provider: providerFunc(func(_ context.Context, m []Message, _ []Tool) (Message, error) {
			calls++
			if calls == 1 {
				return Message{Text: "primeira resposta"}, nil
			}
			for _, msg := range m {
				if msg.Role == "user" && msg.Text == "ajuste extra" {
					seenSteer = true
				}
			}
			return Message{Text: "resposta final"}, nil
		}),
	}
	history, err := e.Run(context.Background(), nil, "tarefa inicial")
	if err != nil {
		t.Fatal(err)
	}
	if calls != 2 || !seenSteer {
		t.Fatalf("expected steer to trigger 2nd step: calls=%d seenSteer=%v history=%+v", calls, seenSteer, history)
	}
}
