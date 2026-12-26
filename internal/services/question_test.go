package services

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"luna/internal/core"
)

func TestQuestionServerRoundTrip(t *testing.T) {
	asked := make(chan string, 1)
	qs, err := newQuestionServer(func(_ context.Context, sessionID, requestID string, questions []core.Question) ([]string, bool, error) {
		if sessionID != "s1" || len(questions) != 2 || !questions[1].IsMultiSelect {
			t.Fatalf("unexpected ask args: %s %+v", sessionID, questions)
		}
		asked <- requestID
		return []string{"(Recomendado) A", "X, Y"}, false, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	defer qs.close()

	url := qs.sessionURL("s1")
	post := func(body map[string]any) rpcResponse {
		raw, _ := json.Marshal(body)
		res, err := http.Post(url, "application/json", bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out rpcResponse
		if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	initRes := post(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": map[string]any{}})
	if initRes.Error != nil {
		t.Fatalf("initialize error: %+v", initRes.Error)
	}

	listRes := post(map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
	if listRes.Error != nil {
		t.Fatalf("tools/list error: %+v", listRes.Error)
	}
	rawList, _ := json.Marshal(listRes.Result)
	if !strings.Contains(string(rawList), `"ask_question"`) {
		t.Fatalf("expected ask_question tool in %s", rawList)
	}

	callRes := post(map[string]any{
		"jsonrpc": "2.0",
		"id":      3,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "ask_question",
			"arguments": map[string]any{
				"questions": []map[string]any{
					{"question": "Q1?", "options": []string{"(Recomendado) A", "B"}},
					{"question": "Q2?", "options": []string{"X", "Y"}, "is_multi_select": true},
				},
			},
		},
	})
	select {
	case <-asked:
	case <-time.After(time.Second):
		t.Fatal("ask handler was not called")
	}
	rawCall, _ := json.Marshal(callRes.Result)
	if !strings.Contains(string(rawCall), "Q1: (Recomendado) A") || !strings.Contains(string(rawCall), "Q2: X, Y") {
		t.Fatalf("unexpected tool result: %s", rawCall)
	}
}

func TestWithBuiltinsIncludesQuestionCommand(t *testing.T) {
	list := WithBuiltins([]core.Command{{Name: "compact"}})
	if len(list) != 6 || list[0].Name != pluginCommand || list[1].Name != promptSystemCommand || list[2].Name != visualsCommand || list[3].Name != browserCommand || list[4].Name != questionCommand {
		t.Fatalf("unexpected builtins: %+v", list)
	}
}

func TestQuestionToggleControlsEveryMessage(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)

	if on, err := f.sessions.QuestionOn(v.ID); err != nil || on {
		t.Fatalf("expected toggle off by default, got %v %v", on, err)
	}
	// Using @luna-question once must not flip the persistent toggle on.
	if err := f.sessions.Prompt(v.ID, "@luna-question alinhar escopo"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if on, err := f.sessions.QuestionOn(v.ID); err != nil || on {
		t.Fatalf("expected toggle to stay off after @luna-question, got %v %v", on, err)
	}

	// Turning the toggle on keeps the guide injected once per conversation for prompt caching.
	if err := f.sessions.SetQuestionOn(v.ID, true); err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Prompt(v.ID, "nova tarefa sem comando"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	h := f.history(t, v.ID)
	if !strings.Contains(h, "A mensagem acima usa `@luna-plan`") {
		t.Fatalf("expected embedded question guide on first turn, got: %s", h)
	}
	if strings.Contains(h, "echo: nova tarefa sem comando\n\nA mensagem acima") {
		t.Fatalf("expected question guide not to be repeated in same conversation, got: %s", h)
	}
	if err := f.sessions.SetQuestionOn(v.ID, false); err != nil {
		t.Fatal(err)
	}
	if on, err := f.sessions.QuestionOn(v.ID); err != nil || on {
		t.Fatalf("expected toggle off after SetQuestionOn(false), got %v %v", on, err)
	}
}

func TestAskQuestionRejectedWhenPlanningInactive(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)

	_, _, err := f.sessions.askQuestion(context.Background(), v.ID, "q-blocked", []core.Question{{Question: "Qual?", Options: []string{"A", "B"}}})
	if err != errQuestionDisabled {
		t.Fatalf("expected errQuestionDisabled when planning is off, got %v", err)
	}
	items, err := f.sessions.History(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range items {
		if it.Type == core.ItemQuestion {
			t.Fatalf("unexpected question item persisted when planning is off: %+v", it)
		}
	}
}
