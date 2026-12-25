package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGeminiToolRoundTripPreservesSignature(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path != "/v1beta/models/test:generateContent" || r.Header.Get("x-goog-api-key") != "test-key" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		var request struct {
			Contents []geminiContent `json:"contents"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		if requests == 1 {
			_, _ = w.Write([]byte(`{"candidates":[{"finishReason":"STOP","content":{"role":"model","parts":[{"functionCall":{"name":"read","args":{}},"thoughtSignature":"opaque"}]}}]}`))
			return
		}
		if len(request.Contents) != 3 || request.Contents[1].Parts[0].ThoughtSignature != "opaque" || request.Contents[2].Parts[0].FunctionResponse.Name != "read" {
			t.Errorf("bad contents: %+v", request.Contents)
		}
		_, _ = w.Write([]byte(`{"candidates":[{"finishReason":"STOP","content":{"role":"model","parts":[{"text":"done"}]}}]}`))
	}))
	defer server.Close()
	e := Engine{Provider: &GeminiProvider{BaseURL: server.URL + "/v1beta", Model: "test", Key: "test-key"}, MaxSteps: 3, Tools: []Tool{{Name: "read", Schema: json.RawMessage(`{"type":"object"}`), Run: func(context.Context, json.RawMessage) (string, error) { return "result", nil }}}}
	messages, err := e.Run(context.Background(), nil, "hello")
	if err != nil || requests != 2 || messages[len(messages)-1].Text != "done" {
		t.Fatalf("err=%v requests=%d messages=%+v", err, requests, messages)
	}
}
