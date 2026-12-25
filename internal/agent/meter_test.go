package agent

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
)

func TestMeterBlocksUnknownPriceBeforeRequest(t *testing.T) {
	m, _ := NewMeter(nil, "")
	var called bool
	p := MeteredProvider{Meter: m, MoneyLimit: 100, Provider: providerFunc(func(context.Context, []Message, []Tool) (Message, error) { called = true; return Message{}, nil })}
	if _, err := p.Complete(context.Background(), nil, nil); err == nil || called {
		t.Fatalf("err=%v called=%v", err, called)
	}
}
func TestMeterCountsConcurrentAgentsAndStopsAtLimit(t *testing.T) {
	m, _ := NewMeter(nil, "")
	var calls atomic.Int32
	var wg sync.WaitGroup
	p := MeteredProvider{Meter: m, TokenLimit: 4, Price: Price{Known: true, InputMicros: 1000000, OutputMicros: 1000000}, Provider: providerFunc(func(context.Context, []Message, []Tool) (Message, error) {
		calls.Add(1)
		return Message{Usage: &Usage{InputTokens: 1, OutputTokens: 1}}, nil
	})}
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = p.Complete(context.Background(), nil, nil) }()
	}
	wg.Wait()
	state := m.Snapshot()
	if calls.Load() > 4 || state.InputTokens != int64(calls.Load()) || state.OutputTokens != int64(calls.Load()) || state.CostMicros != int64(calls.Load())*2 {
		t.Fatalf("calls=%d state=%+v", calls.Load(), state)
	}
	if _, err := p.Complete(context.Background(), nil, nil); err == nil {
		t.Fatal("request after limit")
	}
}
func TestMeterRestartTreatsInflightAsUnknown(t *testing.T) {
	db := memorySettings{}
	m, _ := NewMeter(db, "s")
	if err := m.start(100, 0, Price{}); err != nil {
		t.Fatal(err)
	}
	reopened, err := NewMeter(db, "s")
	if err != nil {
		t.Fatal(err)
	}
	if !reopened.Snapshot().Uncertain {
		t.Fatal("lost pending usage")
	}
	if err = reopened.start(100, 0, Price{}); err == nil {
		t.Fatal("accepted request with unknown usage")
	}
}
func TestMeterFailedCallMarksUsageUnknown(t *testing.T) {
	m, _ := NewMeter(nil, "")
	p := MeteredProvider{Meter: m, TokenLimit: 100, Provider: providerFunc(func(context.Context, []Message, []Tool) (Message, error) { return Message{}, errors.New("failed") })}
	_, _ = p.Complete(context.Background(), nil, nil)
	if _, err := p.Complete(context.Background(), nil, nil); err == nil || !m.Snapshot().Uncertain {
		t.Fatal("unknown usage did not block limit")
	}
}
