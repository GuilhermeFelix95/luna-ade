package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestPlainHTTPNeedsTheEvaluationFlag(t *testing.T) {
	body := `{"choices":[{"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2}}`
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
	strict := &OpenAIProvider{BaseURL: "http://model.internal:8080/v1", Model: "m", Client: client}
	if _, err := strict.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil); err == nil {
		t.Fatal("accepted plain HTTP outside loopback")
	}
	evaluation := &OpenAIProvider{BaseURL: "http://model.internal:8080/v1", Model: "m", Client: client, AllowInsecureHTTP: true}
	if answer, err := evaluation.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil); err != nil || answer.Text != "ok" {
		t.Fatalf("answer=%+v err=%v", answer, err)
	}
}

func TestOneKeyListsToolModelsAndResolvesAnyOfThem(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/models" || r.Header.Get("Authorization") != "Bearer secret" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = fmt.Fprint(w, `{"data":[
			{"id":"glm","reasoning_efforts":["low","high"],"supported_parameters":["tools"],"architecture":{"output_modalities":["text"]}},
			{"id":"video","supported_parameters":["stream"],"architecture":{"output_modalities":["video"]}},
			{"id":"llama3:8b"},{"id":"text-embedding-3"}]}`)
	}))
	defer server.Close()
	providers := NewProvidersWithVault(memorySettings{}, &fakeVault{secrets: map[string]string{}})
	saved, err := providers.Save(ProviderConfig{Name: "k", Kind: "compatible", BaseURL: server.URL, PriceKnown: true, InputPriceMicros: 5}, "secret")
	if err != nil {
		t.Fatalf("a profile without a default model was refused: %v", err)
	}
	models, err := providers.Models(context.Background(), saved.ID)
	if err != nil || len(models) != 2 || models[0].ID != "glm" || !slices.Equal(models[0].Efforts, []string{"low", "high"}) || models[1].ID != "llama3:8b" {
		t.Fatalf("models=%v err=%v", models, err)
	}
	provider, config, err := providers.ResolveProfile(saved.ID + ":llama3:8b")
	if err != nil || config.Model != "llama3:8b" || config.PriceKnown || provider.(*OpenAIProvider).Model != "llama3:8b" {
		t.Fatalf("config=%+v err=%v", config, err)
	}
	if _, _, err = providers.ResolveProfile(saved.ID); err == nil {
		t.Fatal("resolved without a model")
	}
}

func TestReasoningContentReturnsToTheSameModelOnly(t *testing.T) {
	var sent []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sent = append(sent, string(body))
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"reasoning_content\":\"think\"}}]}\n\ndata: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
	}))
	defer server.Close()
	deepseek := OriginProvider{Provider: &OpenAIProvider{BaseURL: server.URL, Model: "d"}, Source: "p:d"}
	history := []Message{{Role: "user", Text: "hi"}}
	answer, err := deepseek.Stream(context.Background(), history, nil, nil)
	if err != nil || answer.Text != "ok" || answer.ProviderSource != "p:d" {
		t.Fatalf("answer=%+v err=%v", answer, err)
	}
	history = append(history, answer, Message{Role: "user", Text: "again"})
	stored, _ := json.Marshal(history)
	var loaded []Message
	if err = json.Unmarshal(stored, &loaded); err != nil {
		t.Fatal(err)
	}
	if _, err = deepseek.Stream(context.Background(), loaded, nil, nil); err != nil {
		t.Fatal(err)
	}
	other := OriginProvider{Provider: deepseek.Provider, Source: "p:other"}
	if _, err = other.Stream(context.Background(), loaded, nil, nil); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(sent[1], `"reasoning_content":"think"`) || strings.Contains(sent[2], "reasoning_content") {
		t.Fatalf("sent=%v", sent[1:])
	}
}

func TestCutResponseIsRetriedInSmallerParts(t *testing.T) {
	var sent []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sent = append(sent, string(body))
		w.Header().Set("Content-Type", "text/event-stream")
		reason := []string{`"length"`, `null`, `"stop"`}[min(len(sent)-1, 2)]
		_, _ = fmt.Fprintf(w, "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"x\"},\"finish_reason\":%s}]}\n\n", reason)
	}))
	defer server.Close()
	provider := &OpenAIProvider{BaseURL: server.URL, Model: "m"}
	provider.Tune("high", 1_000_000, 0)
	engine := Engine{Provider: provider, MaxSteps: 5, OnDelta: func(string) {}}
	messages, err := engine.Run(context.Background(), nil, "write")
	if err != nil || len(sent) != 3 || messages[len(messages)-1].Text != "x" {
		t.Fatalf("requests=%d messages=%+v err=%v", len(sent), messages, err)
	}
	if !strings.Contains(sent[0], `"reasoning_effort":"high"`) || !strings.Contains(sent[0], `"max_tokens":32768`) || !strings.Contains(sent[1], "partes menores") {
		t.Fatalf("sent=%v", sent)
	}
}
