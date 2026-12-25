package eval

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// fakeAPI is a minimal OpenAI-compatible server: it answers /models and plays
// back the scripted chat responses, recording what the agent sent.
type fakeAPI struct {
	mu        sync.Mutex
	responses []string
	requests  []string
}

func (f *fakeAPI) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/models":
			w.Header().Set("Content-Type", "application/json")
			_, _ = fmt.Fprint(w, `{"data":[{"id":"fake","context_length":1000000,"max_output_tokens":4096,"reasoning_efforts":["low","high"],"supported_parameters":["tools"]}]}`)
		case r.Method == http.MethodPost && r.URL.Path == "/chat/completions":
			body, _ := io.ReadAll(r.Body)
			f.mu.Lock()
			f.requests = append(f.requests, string(body))
			response := f.responses[min(len(f.requests)-1, len(f.responses)-1)]
			f.mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			_, _ = fmt.Fprint(w, response)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
}

func (f *fakeAPI) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.requests)
}

const writeFileCall = `{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"write_file","arguments":"{\"path\":\"answer.txt\",\"content\":\"feito\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":10,"completion_tokens":5}}`

const finalAnswer = `{"choices":[{"message":{"role":"assistant","content":"terminei"},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":7}}`

func TestRunUsesTheToolsAndReportsUsage(t *testing.T) {
	api := &fakeAPI{responses: []string{writeFileCall, finalAnswer}}
	server := httptest.NewServer(api.handler())
	defer server.Close()
	dir := t.TempDir()
	var logs []string
	result, err := Run(context.Background(), Config{
		Kind: "compatible", BaseURL: server.URL, Model: "fake", Dir: dir, Prompt: "faça",
		Log: func(line string) { logs = append(logs, line) },
	})
	if err != nil {
		t.Fatalf("run: %v (logs=%v)", err, logs)
	}
	if result.Final != "terminei" || result.Steps != 2 || result.ToolCalls != 1 || result.InputTokens != 30 || result.OutputTokens != 12 || result.Model != "fake" {
		t.Fatalf("result=%+v", result)
	}
	if result.CostKnown {
		t.Fatal("cost must be unknown without a price")
	}
	if data, err := os.ReadFile(filepath.Join(dir, "answer.txt")); err != nil || string(data) != "feito" {
		t.Fatalf("written=%q err=%v", data, err)
	}
	if api.count() != 2 {
		t.Fatalf("requests=%d", api.count())
	}
	first := api.requests[0]
	for _, want := range []string{`"write_file"`, `"run_command"`, `"model":"fake"`} {
		if !strings.Contains(first, want) {
			t.Fatalf("request without %s: %s", want, first)
		}
	}
	if len(logs) == 0 {
		t.Fatal("expected progress logs")
	}
}

func TestRunExecutesCommandsInTheDirectory(t *testing.T) {
	call := `{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"c2","type":"function","function":{"name":"run_command","arguments":"{\"command\":\"printf ok > cmd.txt\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":8,"completion_tokens":4}}`
	api := &fakeAPI{responses: []string{call, finalAnswer}}
	server := httptest.NewServer(api.handler())
	defer server.Close()
	dir := t.TempDir()
	result, err := Run(context.Background(), Config{Kind: "compatible", BaseURL: server.URL, Model: "fake", Dir: dir, Prompt: "rode"})
	if err != nil || result.ToolCalls != 1 {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "cmd.txt")); err != nil || string(data) != "ok" {
		t.Fatalf("command output=%q err=%v", data, err)
	}
}

func TestRunRejectsMissingModelAndEndpoint(t *testing.T) {
	if _, err := Run(context.Background(), Config{Dir: t.TempDir(), Prompt: "x"}); err == nil {
		t.Fatal("accepted a turn without a model")
	}
	if _, err := Run(context.Background(), Config{Kind: "compatible", Model: "m", Dir: t.TempDir(), Prompt: "x"}); err == nil {
		t.Fatal("accepted a compatible provider without an endpoint")
	}
}

func TestRunKeepsTheFinalAnswerOnFailure(t *testing.T) {
	api := &fakeAPI{responses: []string{finalAnswer}}
	server := httptest.NewServer(api.handler())
	defer server.Close()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	result, err := Run(ctx, Config{Kind: "compatible", BaseURL: server.URL, Model: "fake", Dir: t.TempDir(), Prompt: "x"})
	if err == nil || result.Error == "" {
		t.Fatalf("result=%+v err=%v", result, err)
	}
	if api.count() != 0 {
		t.Fatalf("called the API after cancellation: %d", api.count())
	}
}

func TestResultJSONCarriesTheError(t *testing.T) {
	data, err := json.Marshal(Result{Final: "x", Error: "falhou"})
	if err != nil || !strings.Contains(string(data), `"error":"falhou"`) {
		t.Fatalf("json=%s err=%v", data, err)
	}
}
