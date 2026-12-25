package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAnthropicToolRoundTrip(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path != "/v1/messages" || r.Header.Get("x-api-key") != "test" || r.Header.Get("anthropic-version") != "2023-06-01" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		var request struct {
			Messages []anthropicMessage `json:"messages"`
			Tools    []anthropicTool    `json:"tools"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		if requests == 1 {
			if len(request.Tools) != 1 {
				t.Error("missing tool")
			}
			_, _ = w.Write([]byte(`{"stop_reason":"tool_use","content":[{"type":"tool_use","id":"id1","name":"read","input":{}}]}`))
			return
		}
		if len(request.Messages) != 3 || request.Messages[2].Content[0].ToolUseID != "id1" || request.Messages[2].Content[0].Content != "result" {
			t.Errorf("bad messages: %+v", request.Messages)
		}
		_, _ = w.Write([]byte(`{"stop_reason":"end_turn","content":[{"type":"text","text":"done"}]}`))
	}))
	defer server.Close()
	e := Engine{Provider: &AnthropicProvider{BaseURL: server.URL + "/v1", Model: "test", Key: "test"}, MaxSteps: 3, Tools: []Tool{{Name: "read", Schema: json.RawMessage(`{"type":"object"}`), Run: func(context.Context, json.RawMessage) (string, error) { return "result", nil }}}}
	m, err := e.Run(context.Background(), nil, "hello")
	if err != nil || requests != 2 || m[len(m)-1].Text != "done" {
		t.Fatalf("err=%v requests=%d messages=%+v", err, requests, m)
	}
}

func TestAnthropicCachesSystemAndLastTool(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct {
			System []anthropicSystemBlock `json:"system"`
			Tools  []anthropicTool        `json:"tools"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		if len(request.System) != 1 || request.System[0].CacheControl == nil || request.System[0].CacheControl.Type != "ephemeral" {
			t.Errorf("expected cached system block, got %+v", request.System)
		}
		if len(request.Tools) != 2 || request.Tools[0].CacheControl != nil || request.Tools[1].CacheControl == nil || request.Tools[1].CacheControl.Type != "ephemeral" {
			t.Errorf("expected cache_control only on last tool, got %+v", request.Tools)
		}
		_, _ = w.Write([]byte(`{"stop_reason":"end_turn","content":[{"type":"text","text":"ok"}]}`))
	}))
	defer server.Close()
	p := &AnthropicProvider{BaseURL: server.URL + "/v1", Model: "test", Key: "test"}
	_, err := p.Complete(context.Background(),
		[]Message{{Role: "system", Text: "lean prompt"}, {Role: "user", Text: "hi"}},
		[]Tool{{Name: "a", Schema: json.RawMessage(`{"type":"object"}`)}, {Name: "b", Schema: json.RawMessage(`{"type":"object"}`)}},
	)
	if err != nil {
		t.Fatal(err)
	}
}
