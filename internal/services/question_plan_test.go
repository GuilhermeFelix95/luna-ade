package services

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"luna/internal/core"
)

// An agent with no task tool of its own publishes its steps over Luna's MCP.
func TestQuestionServerUpdatePlan(t *testing.T) {
	var got []core.PlanEntry
	qs, err := newQuestionServer(
		func(context.Context, string, string, []core.Question) ([]string, bool, error) { return nil, false, nil },
		func(sessionID string, steps []core.PlanEntry) error {
			if sessionID != "s1" {
				t.Fatalf("unexpected session %s", sessionID)
			}
			got = steps
			return nil
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	defer qs.close()

	post := func(method string, params any) string {
		raw, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
		res, err := http.Post(qs.sessionURL("s1"), "application/json", bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out bytes.Buffer
		_, _ = out.ReadFrom(res.Body)
		return out.String()
	}
	call := func(status string) string {
		return post("tools/call", map[string]any{"name": "update_plan", "arguments": map[string]any{
			"steps": []map[string]any{{"content": "Ler o código", "status": status}},
		}})
	}

	if list := post("tools/list", map[string]any{}); !bytes.Contains([]byte(list), []byte(`"update_plan"`)) {
		t.Fatalf("update_plan not listed: %s", list)
	}
	out := call("in_progress")
	t.Logf("call: %s", out)
	if len(got) != 1 || got[0].Status != "in_progress" {
		t.Fatalf("steps not received: %+v", got)
	}
	got = nil
	if out := call("bogus"); got != nil || !bytes.Contains([]byte(out), []byte(`"isError":true`)) {
		t.Fatalf("a bad status must be refused: %s", out)
	}
}
