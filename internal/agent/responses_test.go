package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOpenAIResponsesProviderCompleteAndToolCalls(t *testing.T) {
	var gotPath, gotAuth string
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"status":"completed",
			"usage":{"input_tokens":120,"output_tokens":30,"input_tokens_details":{"cached_tokens":20}},
			"output":[
				{"type":"message","content":[{"type":"output_text","text":"Vou ler o arquivo."}]},
				{"type":"function_call","call_id":"call_1","name":"read_file","arguments":"{\"path\":\"a.go\"}"}
			]
		}`))
	}))
	defer srv.Close()

	p := &OpenAIResponsesProvider{BaseURL: srv.URL, Model: "gpt-5-codex", Key: "tok", Client: srv.Client()}
	msg, err := p.Complete(context.Background(), []Message{
		{Role: "system", Text: "seja breve"},
		{Role: "user", Text: "leia a.go"},
	}, []Tool{{Name: "read_file", Description: "read", Schema: json.RawMessage(`{"type":"object"}`)}})
	if err != nil {
		t.Fatalf("Complete failed: %v", err)
	}
	if gotPath != "/responses" || gotAuth != "Bearer tok" {
		t.Fatalf("got path=%q auth=%q", gotPath, gotAuth)
	}
	if msg.Text != "Vou ler o arquivo." || len(msg.Calls) != 1 || msg.Calls[0].ID != "call_1" || msg.Calls[0].Name != "read_file" {
		t.Fatalf("unexpected msg: %+v", msg)
	}
	if msg.Usage == nil || msg.Usage.InputTokens != 120 || msg.Usage.OutputTokens != 30 || msg.Usage.CachedTokens != 20 {
		t.Fatalf("unexpected usage: %+v", msg.Usage)
	}
}

func TestOpenAIResponsesProviderStream(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte(strings.Join([]string{
			`data: {"type":"response.output_text.delta","delta":"Olá "}`,
			``,
			`data: {"type":"response.output_text.delta","delta":"mundo!"}`,
			``,
			`data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":10,"output_tokens":5},"output":[{"type":"message","content":[{"type":"output_text","text":"Olá mundo!"}]}]}}`,
			``,
		}, "\n")))
	}))
	defer srv.Close()

	var streamed strings.Builder
	p := &OpenAIResponsesProvider{BaseURL: srv.URL, Model: "gpt-5-codex", Key: "tok", Client: srv.Client()}
	msg, err := p.Stream(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil, func(s string) {
		streamed.WriteString(s)
	})
	if err != nil {
		t.Fatalf("Stream failed: %v", err)
	}
	if streamed.String() != "Olá mundo!" || msg.Text != "Olá mundo!" {
		t.Fatalf("got streamed=%q text=%q", streamed.String(), msg.Text)
	}
}
