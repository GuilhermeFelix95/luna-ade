package agent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProviderUsageReported(t *testing.T) {
	tests := []struct {
		name, body string
		want       Usage
	}{
		{"openai", `{"usage":{"prompt_tokens":10,"completion_tokens":4,"prompt_tokens_details":{"cached_tokens":3}},"choices":[{"finish_reason":"stop","message":{"content":"ok"}}]}`, Usage{InputTokens: 10, OutputTokens: 4, CachedTokens: 3}},
		{"anthropic", `{"usage":{"input_tokens":7,"output_tokens":4,"cache_read_input_tokens":2,"cache_creation_input_tokens":1},"stop_reason":"end_turn","content":[{"type":"text","text":"ok"}]}`, Usage{InputTokens: 10, OutputTokens: 4, CachedTokens: 2}},
		{"google", `{"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":3,"thoughtsTokenCount":1,"cachedContentTokenCount":2},"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"ok"}]}}]}`, Usage{InputTokens: 10, OutputTokens: 4, CachedTokens: 2}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(tt.body)) }))
			defer s.Close()
			var p Provider
			switch tt.name {
			case "openai":
				p = &OpenAIProvider{BaseURL: s.URL, Model: "m"}
			case "anthropic":
				p = &AnthropicProvider{BaseURL: s.URL, Model: "m", Key: "k"}
			case "google":
				p = &GeminiProvider{BaseURL: s.URL, Model: "m", Key: "k"}
			}
			m, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "hi"}}, nil)
			if err != nil || m.Usage == nil || *m.Usage != tt.want {
				t.Fatalf("usage=%+v err=%v", m.Usage, err)
			}
		})
	}
}
