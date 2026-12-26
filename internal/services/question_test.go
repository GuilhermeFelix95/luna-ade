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
	}, nil)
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

func TestAskQuestionSurvivesTimeoutAndForwardsLateAnswer(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if err := f.sessions.SetQuestionOn(v.ID, true); err != nil {
		t.Fatal(err)
	}
	qs, err := f.sessions.ensureQuestionServer()
	if err != nil {
		t.Fatal(err)
	}
	c := f.sessions.chat(v.ID)
	c.mu.Lock()
	c.question = qs.sessionURL(v.ID)
	c.mu.Unlock()

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan bool, 1)
	go func() {
		_, cancelled, err := f.sessions.askQuestion(ctx, v.ID, "q-timeout", []core.Question{{Question: "Qual?", Options: []string{"A", "B"}}})
		if err != nil {
			t.Errorf("unexpected error: %v", err)
		}
		done <- cancelled
	}()

	// Wait until the pending question is recorded, then simulate client timeout.
	deadline := time.Now().Add(time.Second)
	for {
		c.mu.Lock()
		_, ok := c.pending["q-timeout"]
		c.mu.Unlock()
		if ok {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("question was not registered in pending")
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	if !<-done {
		t.Fatal("expected cancelled=true when MCP client context expired")
	}

	// The card must stay unresolved/pending so the user can still answer.
	c.mu.Lock()
	item := c.pending["q-timeout"]
	c.mu.Unlock()
	if item == nil || item.Resolved {
		t.Fatalf("expected question to stay pending after timeout, got %+v", item)
	}

	// Late answer resolves the item and forwards the reply as a follow-up message.
	if err := f.sessions.AnswerQuestion(v.ID, "q-timeout", []string{"A"}); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	h := f.history(t, v.ID)
	if !strings.Contains(h, "Q1: A") {
		t.Fatalf("expected late answer to be sent as follow-up message, got: %s", h)
	}
}

func TestQuestionToggleOffTakesTheOrderBack(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	send := func(text string) string {
		t.Helper()
		before := len(f.history(t, v.ID))
		if err := f.sessions.Prompt(v.ID, text); err != nil {
			t.Fatal(err)
		}
		f.until(t, v.ID, core.StatusIdle)
		return f.history(t, v.ID)[before:]
	}
	toggle := func(on bool) {
		t.Helper()
		if err := f.sessions.SetQuestionOn(v.ID, on); err != nil {
			t.Fatal(err)
		}
	}

	toggle(true)
	send("um")
	toggle(false)
	if got := send("dois"); !strings.Contains(got, questionOffNote) {
		t.Fatalf("expected the off note, got: %s", got)
	}
	if got := send("tres"); strings.Contains(got, questionOffNote) {
		t.Fatalf("expected the off note only once, got: %s", got)
	}
	toggle(true)
	if got := send("quatro"); !strings.Contains(got, "A mensagem acima usa `@luna-plan`") {
		t.Fatalf("expected the guide again, got: %s", got)
	}
}

func TestStepsAreAskedWhileTheCardIsOn(t *testing.T) {
	f := newFixture(t, "true")
	v := f.conversation(t)
	if err := f.sessions.store.SetSetting(autoStepsKey, "on"); err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Prompt(v.ID, "tarefa"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if h := f.history(t, v.ID); !strings.Contains(h, autoStepsReminder) {
		t.Fatalf("expected the steps reminder, got: %s", h)
	}
}
