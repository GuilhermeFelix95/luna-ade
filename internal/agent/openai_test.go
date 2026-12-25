package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOpenAIProviderToolRoundTrip(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer test-key" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		var request struct {
			Messages []openAIMessage `json:"messages"`
			Tools    []openAITool    `json:"tools"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		w.Header().Set("Content-Type", "application/json")
		if requests == 1 {
			if len(request.Tools) != 1 {
				t.Error("missing tools")
			}
			_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"read","arguments":"{}"}}]}}]}`))
			return
		}
		if len(request.Messages) != 3 || request.Messages[2].ToolCallID != "c1" || string(request.Messages[2].Content) != `"result"` {
			t.Errorf("invalid tool result: %+v", request.Messages)
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"finished"}}]}`))
	}))
	defer server.Close()
	provider := &OpenAIProvider{BaseURL: server.URL + "/v1", Model: "test", Key: "test-key"}
	e := Engine{Provider: provider, MaxSteps: 3, Tools: []Tool{{Name: "read", Schema: json.RawMessage(`{"type":"object"}`), Run: func(context.Context, json.RawMessage) (string, error) { return "result", nil }}}}
	messages, err := e.Run(context.Background(), nil, "hello")
	if err != nil {
		t.Fatal(err)
	}
	if requests != 2 || messages[len(messages)-1].Text != "finished" {
		t.Fatalf("requests=%d messages=%+v", requests, messages)
	}
}
func TestOpenAIProviderDoesNotFollowRedirect(t *testing.T) {
	called := false
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true }))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	_, err := (&OpenAIProvider{BaseURL: server.URL, Model: "test", Key: "secret"}).Complete(context.Background(), []Message{{Role: "user", Text: "hello"}}, nil)
	if err == nil || called || strings.Contains(err.Error(), "secret") {
		t.Fatalf("redirect or secret exposure: %v", err)
	}
}

func TestOpenAIRejectsTruncatedResponse(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"length","message":{"role":"assistant","content":"partial"}}]}`))
	}))
	defer server.Close()
	_, err := (&OpenAIProvider{BaseURL: server.URL, Model: "test"}).Complete(context.Background(), []Message{{Role: "user", Text: "hello"}}, nil)
	if err == nil {
		t.Fatal("truncated response accepted")
	}
}
