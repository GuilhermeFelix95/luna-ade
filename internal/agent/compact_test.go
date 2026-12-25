package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type summarizer struct{ calls *int }

func (s summarizer) Complete(context.Context, []Message, []Tool) (Message, error) {
	*s.calls++
	return Message{Text: "feito até aqui"}, nil
}

func longHistory(output int) []Message {
	messages := []Message{{Role: "system", Text: "regras"}, {Role: "user", Text: "pedido"}}
	for range 10 {
		messages = append(messages,
			Message{Role: "assistant", Calls: []Call{{ID: "c", Name: "read_file", Arguments: json.RawMessage(`{}`)}}},
			Message{Role: "tool", CallID: "c", Text: strings.Repeat("x", output)})
	}
	return messages
}

func TestSummaryIsMadeFromTheOriginalOutput(t *testing.T) {
	var asked string
	c := Compactor{Limit: 40_000, Provider: scripted(func(m []Message) Message {
		asked = m[1].Text
		return Message{Text: "resumo"}
	})}
	history := longHistory(20_000) // about 50k tokens
	history[3].Text = strings.Repeat("x", 15_000) + "MEIO: ABC123"
	out, err := c.Compact(context.Background(), history, false)
	if err != nil || !strings.Contains(asked, "MEIO: ABC123") || ContextTokens(out) > c.Limit {
		t.Fatalf("size=%d err=%v", ContextTokens(out), err)
	}
	if len(out[len(out)-1].Text) != 20_000 {
		t.Fatal("changed the recent output")
	}
}

func TestFailedSummaryShortensOldOutput(t *testing.T) {
	c := Compactor{Limit: 20_000, Provider: scripted(func([]Message) Message { return Message{} })}
	history := longHistory(12_000)
	out, err := c.Compact(context.Background(), history, false)
	if err != nil || len(out) != len(history) || ContextTokens(out) > c.Limit || len(history[3].Text) != 12_000 {
		t.Fatalf("size=%d err=%v", ContextTokens(out), err)
	}
}

func TestEngineStopsWhenItKeepsRereadingAfterSummaries(t *testing.T) {
	steps := 0
	provider := scripted(func(m []Message) Message {
		if strings.Contains(m[0].Text, "resume a conversa") {
			return Message{Text: "resumo"}
		}
		steps++
		return Message{Calls: []Call{{ID: "c", Name: "read_file", Arguments: json.RawMessage(fmt.Sprintf(`{"offset":%d}`, steps%2))}}}
	})
	read := Tool{Name: "read_file", Run: func(context.Context, json.RawMessage) (string, error) { return strings.Repeat("y", 8_000), nil }}
	engine := Engine{Provider: provider, Tools: []Tool{read}, MaxSteps: 50, Compactor: &Compactor{Provider: provider, Limit: 3_000}}
	_, err := engine.Run(context.Background(), []Message{{Role: "system", Text: "regras"}}, "leia")
	if !errors.Is(err, ErrThrashing) || steps > 8 {
		t.Fatalf("steps=%d err=%v", steps, err)
	}
}

func TestCompactSummarizesAndKeepsCallsWithResults(t *testing.T) {
	calls := 0
	var before, after int
	c := Compactor{Provider: summarizer{&calls}, Limit: 1_500, OnCompact: func(a, b int) { before, after = a, b }}
	out, err := c.Compact(context.Background(), longHistory(1_800), false)
	if err != nil || calls != 1 || after >= before {
		t.Fatalf("calls=%d before=%d after=%d err=%v", calls, before, after, err)
	}
	if out[0].Role != "system" || !strings.Contains(out[1].Text, "feito até aqui") || out[2].Role != "assistant" || out[3].Role != "tool" {
		t.Fatalf("out=%+v", out[:4])
	}
	same, _ := c.Compact(context.Background(), out[:2], false)
	if len(same) != 2 || calls != 1 {
		t.Fatal("compacted under the limit")
	}
}

func TestCompactLimit(t *testing.T) {
	for _, c := range []struct{ window, output, user, want int }{
		{1_000_000, 64_000, 0, 983_616},
		{1_000_000, 64_000, 500_000, 500_000},
		{1_000_000, 64_000, 2_000_000, 983_616},
		{32_000, 0, 0, 24_000},
		{0, 0, 0, 383_616},
		{0, 0, 500_000, 500_000},
	} {
		if got := CompactLimit(ModelInfo{ContextWindow: c.window, MaxOutput: c.output}, c.user); got != c.want {
			t.Errorf("%+v: got %d", c, got)
		}
	}
}

func TestFullContextIsSummarizedAndRetried(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		body, _ := io.ReadAll(r.Body)
		if requests == 1 {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = fmt.Fprint(w, `{"error":{"code":"context_length_exceeded","message":"secret detail"}}`)
			return
		}
		text := "feito"
		if strings.Contains(string(body), "resume a conversa") {
			text = "resumo"
		}
		_, _ = fmt.Fprintf(w, `{"choices":[{"message":{"role":"assistant","content":%q},"finish_reason":"stop"}]}`, text)
	}))
	defer server.Close()
	provider := &OpenAIProvider{BaseURL: server.URL, Model: "m"}
	engine := Engine{Provider: provider, MaxSteps: 3, Compactor: &Compactor{Provider: provider, Limit: 100_000}}
	messages, err := engine.Run(context.Background(), longHistory(4_000), "continue")
	if err != nil || requests != 3 || messages[len(messages)-1].Text != "feito" || !strings.Contains(messages[1].Text, "resumo") {
		t.Fatalf("requests=%d err=%v", requests, err)
	}
}

func TestSubagentsCompactTheirOwnConversation(t *testing.T) {
	summaries, steps := 0, 0
	provider := scripted(func(messages []Message) Message {
		if strings.Contains(messages[0].Text, "resume a conversa") {
			summaries++
			return Message{Text: "resumo"}
		}
		if steps++; steps <= 6 {
			return Message{Calls: []Call{{ID: "c", Name: "big", Arguments: json.RawMessage(`{}`)}}}
		}
		return Message{Text: "fim"}
	})
	big := Tool{Name: "big", Run: func(context.Context, json.RawMessage) (string, error) { return strings.Repeat("y", 8_000), nil }}
	tool := DelegateTool(provider, []Tool{big}, nil, 1, nil, &Compactor{Provider: provider, Limit: 4_000}, nil, nil, nil)
	out, err := tool.Run(context.Background(), json.RawMessage(`{"tasks":["leia"]}`))
	if err != nil || summaries == 0 || !strings.Contains(out, "fim") {
		t.Fatalf("out=%q summaries=%d err=%v", out, summaries, err)
	}
}

type scripted func([]Message) Message

func (s scripted) Complete(_ context.Context, m []Message, _ []Tool) (Message, error) {
	return s(m), nil
}

func TestCatalogFillsOnlyOfficialLimits(t *testing.T) {
	catalog := NewPricingCatalog()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"openai":{"models":{"m":{"limit":{"context":400000,"output":128000}}}}}`)
	}))
	defer server.Close()
	catalog.url = server.URL
	if window, output := catalog.Limits(context.Background(), "openai", "m"); window != 400000 || output != 128000 {
		t.Fatal(window, output)
	}
	for _, kind := range []string{"compatible", "google"} {
		if window, _ := catalog.Limits(context.Background(), kind, "m"); window != 0 {
			t.Fatal("limit invented for", kind)
		}
	}
}

func TestOutputIsReducedToFitTheWindow(t *testing.T) {
	messages := []Message{{Role: "user", Text: "oi", Usage: &Usage{InputTokens: 95_000}}}
	for window, want := range map[int]int{100_000: 5_000, 1_000_000: 32_000, 0: 32_000, 90_000: 1_024} {
		if got := fit(32_000, window, messages); got != want {
			t.Errorf("window %d: got %d, want %d", window, got, want)
		}
	}
}
