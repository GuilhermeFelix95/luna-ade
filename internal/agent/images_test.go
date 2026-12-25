package agent

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProvidersEncodeImageAttachments(t *testing.T) {
	for _, kind := range []string{"openai", "anthropic", "google"} {
		t.Run(kind, func(t *testing.T) {
			got := ""
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, _ := io.ReadAll(r.Body)
				got = string(body)
				switch kind {
				case "openai":
					_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"},"finish_reason":"stop"}]}`))
				case "anthropic":
					_, _ = w.Write([]byte(`{"content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn"}`))
				case "google":
					_, _ = w.Write([]byte(`{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"ok"}]}}]}`))
				}
			}))
			defer server.Close()
			var p Provider
			switch kind {
			case "openai":
				p = &OpenAIProvider{BaseURL: server.URL, Model: "test"}
			case "anthropic":
				p = &AnthropicProvider{BaseURL: server.URL, Model: "test", Key: "test"}
			case "google":
				p = &GeminiProvider{BaseURL: server.URL, Model: "test", Key: "test"}
			}
			_, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "descreva [img1]", Images: []Image{{Mark: "img1", Mime: "image/png", Data: []byte("sample")}}}}, nil)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(got, "image/png") || !strings.Contains(got, "c2FtcGxl") {
				t.Fatalf("missing encoded image: %s", got)
			}
		})
	}
}
