package agent

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"
)

func TestDelegateRunsChildrenConcurrently(t *testing.T) {
	var mu sync.Mutex
	count := 0
	both := make(chan struct{})
	p := providerFunc(func(ctx context.Context, _ []Message, _ []Tool) (Message, error) {
		mu.Lock()
		count++
		if count == 2 {
			close(both)
		}
		mu.Unlock()
		select {
		case <-both:
			return Message{Text: "ok"}, nil
		case <-ctx.Done():
			return Message{}, ctx.Err()
		}
	})
	tool := DelegateTool(p, nil, nil, 2, nil, nil, nil, nil, nil)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := tool.Run(ctx, json.RawMessage(`{"tasks":["a","b"]}`))
	if err != nil || out != "Subagente 1: ok\n\nSubagente 2: ok" {
		t.Fatalf("out=%q err=%v", out, err)
	}
}
func TestDelegateRejectsExcess(t *testing.T) {
	tool := DelegateTool(nil, nil, nil, 1, nil, nil, nil, nil, nil)
	if _, err := tool.Run(context.Background(), json.RawMessage(`{"tasks":["1","2","3","4","5","6","7","8","9"]}`)); err == nil {
		t.Fatal("too many children accepted")
	}
}
