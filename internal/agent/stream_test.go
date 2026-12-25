package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOpenAIStreamingToolAndUsage(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request map[string]any
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		if request["stream"] != true {
			t.Error("stream not requested")
		}
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Oi\"},\"finish_reason\":null}]}\n\n")
		_, _ = fmt.Fprint(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"c1\",\"type\":\"function\",\"function\":{\"name\":\"read\",\"arguments\":\"{\\\"path\\\":\"}}]},\"finish_reason\":null}]}\n\n")
		_, _ = fmt.Fprint(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"\\\"a\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\n")
		_, _ = fmt.Fprint(w, "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":3,\"completion_tokens\":2}}\n\ndata: [DONE]\n\n")
	}))
	defer server.Close()
	p := OpenAIProvider{BaseURL: server.URL, Model: "m", StreamUsage: true}
	var delta strings.Builder
	got, err := p.Stream(context.Background(), []Message{{Role: "user", Text: "hi"}}, nil, func(s string) { delta.WriteString(s) })
	if err != nil || delta.String() != "Oi" || got.Text != "Oi" || len(got.Calls) != 1 || string(got.Calls[0].Arguments) != `{"path":"a"}` || got.Usage == nil || got.Usage.InputTokens != 3 {
		t.Fatalf("got=%+v delta=%q err=%v", got, delta.String(), err)
	}
}
func TestOpenAIStreamingRejectsIncompleteTool(t *testing.T) {
	_, err := decodeOpenAIStream(strings.NewReader("data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"id\":\"x\",\"type\":\"function\",\"function\":{\"name\":\"run\",\"arguments\":\"{\"}}]}}]}\n\n"), nil)
	if err == nil {
		t.Fatal("accepted interrupted stream")
	}
}

func TestAnthropicStreamingPreservesSignedThinkingAndToolInput(t *testing.T) {
	stream := `event: message_start
data: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":0}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"","signature":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"reason"}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"opaque"}}

event: content_block_start
data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"call1","name":"read","input":{}}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"path\":\"a\"}"}}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":4}}

event: message_stop
data: {"type":"message_stop"}

`
	response, err := decodeAnthropicStream(strings.NewReader(stream), nil)
	if err != nil {
		t.Fatal(err)
	}
	var parsed struct {
		Content []map[string]any `json:"content"`
		Usage   map[string]int   `json:"usage"`
	}
	if err = json.Unmarshal(response, &parsed); err != nil {
		t.Fatal(err)
	}
	if len(parsed.Content) != 2 || parsed.Content[0]["signature"] != "opaque" || parsed.Content[0]["thinking"] != "reason" || parsed.Usage["input_tokens"] != 10 || parsed.Usage["output_tokens"] != 4 {
		t.Fatalf("bad response %s", response)
	}
}
func TestAnthropicStreamingRejectsTruncatedTool(t *testing.T) {
	stream := "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"tool_use\",\"input\":{}}}\n\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\"}}\n\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"tool_use\"}}\n\ndata: {\"type\":\"message_stop\"}\n\n"
	if _, err := decodeAnthropicStream(strings.NewReader(stream), nil); err == nil {
		t.Fatal("accepted incomplete arguments")
	}
}

func TestGeminiStreamingPreservesOpaqueParts(t *testing.T) {
	stream := `data: {"candidates":[{"content":{"parts":[{"text":"Oi"}]}}]}

data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"read","args":{"path":"a"}},"thoughtSignature":"opaque","futureField":{"x":1}}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":2}}

`
	var text strings.Builder
	result, err := decodeGeminiStream(strings.NewReader(stream), func(s string) { text.WriteString(s) })
	if err != nil || text.String() != "Oi" || !strings.Contains(string(result), `"thoughtSignature":"opaque"`) || !strings.Contains(string(result), `"futureField"`) {
		t.Fatalf("result=%s text=%s err=%v", result, text.String(), err)
	}
}
func TestGeminiStreamingRejectsIncomplete(t *testing.T) {
	if _, err := decodeGeminiStream(strings.NewReader("data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"partial\"}]}}]}\n\n"), nil); err == nil {
		t.Fatal("accepted incomplete response")
	}
}
