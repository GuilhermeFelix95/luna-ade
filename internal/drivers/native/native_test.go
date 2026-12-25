package native

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/drivers"
)

type registry struct{ provider agent.Provider }

func (r registry) List() ([]agent.ProviderConfig, error) {
	return []agent.ProviderConfig{{ID: "one", Name: "Provider", Model: "model"}}, nil
}
func (r registry) ResolveProfile(string) (agent.Provider, agent.ProviderConfig, error) {
	return r.provider, agent.ProviderConfig{ID: "one"}, nil
}

type providerFunc func(context.Context, []agent.Message, []agent.Tool) (agent.Message, error)

func (f providerFunc) Complete(ctx context.Context, m []agent.Message, t []agent.Tool) (agent.Message, error) {
	return f(ctx, m, t)
}
func TestConversationRequiresApprovalAndEmitsResult(t *testing.T) {
	calls := 0
	p := providerFunc(func(_ context.Context, m []agent.Message, _ []agent.Tool) (agent.Message, error) {
		calls++
		if calls == 1 {
			return agent.Message{Calls: []agent.Call{{ID: "1", Name: "write_file", Arguments: json.RawMessage(`{"path":"created.txt","content":"hello"}`)}}}, nil
		}
		return agent.Message{Text: "done"}, nil
	})
	dir := t.TempDir()
	conv, err := (Driver{Registry: registry{p}}).Open(context.Background(), drivers.ConversationConfig{Dir: dir})
	if err != nil {
		t.Fatal(err)
	}
	defer conv.Stop()
	conv.Prompt("write", nil)
	timer := time.After(3 * time.Second)
	for {
		select {
		case ev := <-conv.Events():
			switch e := ev.(type) {
			case drivers.Permission:
				if _, err := os.Stat(filepath.Join(dir, "created.txt")); !os.IsNotExist(err) {
					t.Fatalf("written before approval: %v", err)
				}
				if err := conv.Respond(e.RequestID, "allow"); err != nil {
					t.Fatal(err)
				}
			case drivers.TurnEnd:
				if e.Err != nil {
					t.Fatal(e.Err)
				}
				data, err := os.ReadFile(filepath.Join(dir, "created.txt"))
				if err != nil || string(data) != "hello" {
					t.Fatalf("data=%q err=%v", data, err)
				}
				return
			}
		case <-timer:
			t.Fatal("timed out")
		}
	}
}
func TestStopCancelsPendingApproval(t *testing.T) {
	p := providerFunc(func(context.Context, []agent.Message, []agent.Tool) (agent.Message, error) {
		return agent.Message{Calls: []agent.Call{{ID: "1", Name: "write_file", Arguments: json.RawMessage(`{"path":"x","content":"x"}`)}}}, nil
	})
	conv, err := (Driver{Registry: registry{p}}).Open(context.Background(), drivers.ConversationConfig{Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	conv.Prompt("write", nil)
	for ev := range conv.Events() {
		if _, ok := ev.(drivers.Permission); ok {
			done := make(chan struct{})
			go func() { _ = conv.Stop(); close(done) }()
			select {
			case <-done:
				return
			case <-time.After(3 * time.Second):
				t.Fatal("stop blocked")
			}
		}
	}
}

type listingRegistry struct{ Registry }

func (listingRegistry) List() ([]agent.ProviderConfig, error) {
	return []agent.ProviderConfig{{ID: "p", Name: "Kodo", Kind: "compatible", Model: "b", Credential: "stored"}}, nil
}
func (listingRegistry) Models(context.Context, string) ([]agent.ModelInfo, error) {
	return []agent.ModelInfo{{ID: "a", Efforts: []string{"low"}}, {ID: "b"}}, nil
}

func TestOptionsOfferEveryModelOfAKey(t *testing.T) {
	c := &conversation{registry: listingRegistry{}, ctx: context.Background()}
	options := c.Options()
	if len(options.Models) != 2 || options.Models[0].ID != "p:a" || options.Model != "p:b" {
		t.Fatalf("options=%+v", options)
	}
	if err := c.SetOption(context.Background(), core.KindModel, "p:a"); err != nil || c.Options().Model != "p:a" {
		t.Fatalf("err=%v model=%s", err, c.Options().Model)
	}
	if err := c.SetOption(context.Background(), core.KindModel, "p:missing"); err == nil {
		t.Fatal("unknown model accepted")
	}
	if options = c.Options(); len(options.Efforts) != 2 || options.Effort != defaultEffort {
		t.Fatalf("efforts=%+v", options.Efforts)
	}
	if err := c.SetOption(context.Background(), core.KindEffort, "low"); err != nil || c.Options().Effort != "low" {
		t.Fatalf("err=%v effort=%s", err, c.Options().Effort)
	}
}
