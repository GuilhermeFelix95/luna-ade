package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// deltas serves one streamed answer per request, the last one repeating.
func deltas(t *testing.T, sent *[]string, answers ...[]string) *OpenAIProvider {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		*sent = append(*sent, string(body))
		w.Header().Set("Content-Type", "text/event-stream")
		calls := answers[min(len(*sent), len(answers))-1]
		for _, call := range calls {
			_, _ = fmt.Fprintf(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[%s]}}]}\n\n", call)
		}
		reason := "stop"
		if len(calls) > 0 {
			reason = "tool_calls"
		}
		_, _ = fmt.Fprintf(w, "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":%q}]}\n\n", reason)
	}))
	t.Cleanup(server.Close)
	return &OpenAIProvider{BaseURL: server.URL, Model: "m"}
}

func TestToleratedToolCallShapes(t *testing.T) {
	for name, stream := range map[string][]string{
		"no arguments":    {`{"index":0,"id":"a","type":"function","function":{"name":"list_files","arguments":""}}`},
		"no type, no id":  {`{"index":0,"function":{"name":"list_files","arguments":"{}"}}`},
		"repeated header": {`{"index":0,"id":"a","type":"function","function":{"name":"list_files","arguments":"{"}}`, `{"index":0,"id":"a","type":"function","function":{"name":"list_files","arguments":"}"}}`},
		"same index":      {`{"index":0,"id":"a","type":"function","function":{"name":"list_files","arguments":"{}"}}`, `{"index":0,"id":"b","type":"function","function":{"name":"list_files","arguments":"{}"}}`},
	} {
		var sent []string
		answer, err := deltas(t, &sent, stream).Stream(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil, nil)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		want := 1
		if name == "same index" {
			want = 2
		}
		if len(answer.Calls) != want {
			t.Errorf("%s: calls=%+v", name, answer.Calls)
		}
		for _, call := range answer.Calls {
			if call.ID == "" || call.Name != "list_files" || string(call.Arguments) != "{}" {
				t.Errorf("%s: call=%+v", name, call)
			}
		}
	}
}

func TestBrokenToolCallIsAskedAgain(t *testing.T) {
	var sent []string
	broken := []string{`{"index":0,"id":"a","type":"function","function":{"name":"list_files","arguments":"{\"path\":"}}`}
	engine := Engine{Provider: deltas(t, &sent, broken, nil), MaxSteps: 4, OnDelta: func(string) {}, Tools: []Tool{{Name: "list_files", Schema: json.RawMessage(`{"type":"object"}`), Run: func(context.Context, json.RawMessage) (string, error) { return "", nil }}}}
	if _, err := engine.Run(context.Background(), nil, "oi"); err != nil || len(sent) != 2 || !strings.Contains(sent[1], "list_files") || !strings.Contains(sent[1], "JSON") {
		t.Fatalf("requests=%d err=%v", len(sent), err)
	}
	sent = nil
	engine.Provider = deltas(t, &sent, broken)
	_, err := engine.Run(context.Background(), nil, "oi")
	if err == nil || len(sent) != 3 || !strings.Contains(err.Error(), "list_files") {
		t.Fatalf("requests=%d err=%v", len(sent), err)
	}
}
