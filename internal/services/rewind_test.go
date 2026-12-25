package services

import (
	"encoding/json"
	"testing"

	"luna/internal/agent"
	"luna/internal/core"
)

func TestRewindRemovesItemsAndTrimsNativeHistory(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentLuna, "rewind test", false, false)
	if err != nil {
		t.Fatal(err)
	}
	seqItems := []core.Item{
		{Seq: 0, Type: core.ItemUser, Text: "primeira"},
		{Seq: 1, Type: core.ItemMessage, Text: "resposta 1"},
		{Seq: 2, Type: core.ItemUser, Text: "segunda"},
		{Seq: 3, Type: core.ItemMessage, Text: "resposta 2"},
	}
	for _, it := range seqItems {
		if err := f.sessions.store.PutItem(v.ID, it, 1); err != nil {
			t.Fatal(err)
		}
	}
	history := []agent.Message{
		{Role: "system", Text: "sys"},
		{Role: "user", Text: "primeira"},
		{Role: "assistant", Text: "resposta 1"},
		{Role: "user", Text: "segunda"},
		{Role: "assistant", Text: "resposta 2"},
	}
	raw, err := json.Marshal(history)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.store.SetNativeState(v.ID, "history", string(raw)); err != nil {
		t.Fatal(err)
	}

	got, err := f.sessions.Rewind(v.ID, 2)
	if err != nil || got != "segunda" {
		t.Fatalf("got=%q err=%v", got, err)
	}
	items, err := f.sessions.store.Items(v.ID)
	if err != nil || len(items) != 2 {
		t.Fatalf("expected 2 remaining items, got %+v err=%v", items, err)
	}
	afterRaw, err := f.sessions.store.NativeState(v.ID, "history")
	if err != nil {
		t.Fatal(err)
	}
	var after []agent.Message
	if err := json.Unmarshal([]byte(afterRaw), &after); err != nil {
		t.Fatal(err)
	}
	if len(after) != 3 || after[0].Role != "system" || after[1].Text != "primeira" || after[2].Text != "resposta 1" {
		t.Fatalf("unexpected rewound native history: %+v", after)
	}
}
