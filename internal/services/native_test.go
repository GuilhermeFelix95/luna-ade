package services

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/drivers/native"
)

type nativeRegistry struct{}

func (nativeRegistry) List() ([]agent.ProviderConfig, error) {
	return []agent.ProviderConfig{{ID: "fake", Name: "fake", Model: "fake", Credential: "stored"}}, nil
}
func (nativeRegistry) ResolveProfile(string) (agent.Provider, agent.ProviderConfig, error) {
	return nativeProvider{}, agent.ProviderConfig{ID: "fake"}, nil
}

type nativeProvider struct{}

func (nativeProvider) Complete(_ context.Context, m []agent.Message, tools []agent.Tool) (agent.Message, error) {
	for _, msg := range m {
		if msg.Role == "tool" {
			return agent.Message{Text: "resposta recebida"}, nil
		}
	}
	return agent.Message{Calls: []agent.Call{{ID: "q1", Name: "ask_question", Arguments: json.RawMessage(`{"questions":[{"question":"Qual?","options":["(Recomendado) A","B"]}]}`)}}}, nil
}
func TestNativePlanningUsesSelectorWithPrewarmedSession(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.agents.Chats[core.AgentLuna] = native.Driver{Registry: nativeRegistry{}}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.WakeNew(p.ID, core.AgentLuna, false, false); err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentLuna, "native", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.SetQuestionOn(v.ID, true); err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.Prompt(v.ID, "ajude"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusWaiting)
	items, err := f.sessions.History(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	var item core.Item
	for _, i := range items {
		if i.Type == core.ItemQuestion {
			item = i
		}
	}
	if item.RequestID == "" || len(item.Questions) != 1 {
		t.Fatalf("no question selector: %+v", items)
	}
	if err = f.sessions.AnswerQuestion(v.ID, item.RequestID, []string{"(Recomendado) A"}); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
}

type resumeRegistry struct{ observed chan int }

func (r resumeRegistry) List() ([]agent.ProviderConfig, error) {
	return []agent.ProviderConfig{{ID: "fake", Name: "fake", Model: "fake", Credential: "stored"}}, nil
}
func (r resumeRegistry) ResolveProfile(string) (agent.Provider, agent.ProviderConfig, error) {
	return resumeProvider{r.observed}, agent.ProviderConfig{ID: "fake"}, nil
}

type resumeProvider struct{ observed chan int }

func (p resumeProvider) Complete(_ context.Context, m []agent.Message, _ []agent.Tool) (agent.Message, error) {
	users := 0
	for _, v := range m {
		if v.Role == "user" {
			users++
		}
	}
	p.observed <- users
	return agent.Message{Text: "ok", Usage: &agent.Usage{InputTokens: 1, OutputTokens: 1}}, nil
}
func TestNativeConversationResumesStoredHistory(t *testing.T) {
	f := newFixture(t, "true")
	seen := make(chan int, 2)
	f.sessions.agents.Chats[core.AgentLuna] = native.Driver{Registry: resumeRegistry{seen}, Store: f.sessions.store}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentLuna, "native", false, false)
	if err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.Prompt(v.ID, "first"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := <-seen; got != 1 {
		t.Fatalf("first request had %d users", got)
	}
	f.sessions.closeChat(v.ID)()
	if err = f.sessions.Prompt(v.ID, "second"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := <-seen; got != 2 {
		t.Fatalf("resumed request had %d users", got)
	}
}

type planRegistry struct{ calls *int }

func (r planRegistry) List() ([]agent.ProviderConfig, error) {
	return []agent.ProviderConfig{{ID: "fake", Name: "fake", Model: "fake", Credential: "stored"}}, nil
}
func (r planRegistry) ResolveProfile(string) (agent.Provider, agent.ProviderConfig, error) {
	return planProvider{r.calls}, agent.ProviderConfig{ID: "fake"}, nil
}

type planProvider struct{ calls *int }

func (p planProvider) Complete(_ context.Context, _ []agent.Message, _ []agent.Tool) (agent.Message, error) {
	*p.calls++
	switch *p.calls {
	case 1:
		return agent.Message{Text: "```luna-plan-summary\nPlano\n```", Calls: []agent.Call{{ID: "a", Name: "write_file", Arguments: json.RawMessage(`{"path":"planned.txt","content":"done"}`)}}, Usage: &agent.Usage{InputTokens: 1, OutputTokens: 1}}, nil
	case 2:
		return agent.Message{Calls: []agent.Call{{ID: "b", Name: "write_file", Arguments: json.RawMessage(`{"path":"planned.txt","content":"done"}`)}}, Usage: &agent.Usage{InputTokens: 1, OutputTokens: 1}}, nil
	default:
		return agent.Message{Text: "feito", Usage: &agent.Usage{InputTokens: 1, OutputTokens: 1}}, nil
	}
}
func TestNativeManualPlanWaitsForExplicitApproval(t *testing.T) {
	f := newFixture(t, "true")
	calls := 0
	f.sessions.agents.Chats[core.AgentLuna] = native.Driver{Registry: planRegistry{&calls}, Store: f.sessions.store}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentLuna, "native", true, false)
	if err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.SetQuestionOn(v.ID, true); err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.store.SetSetting(planAutoImplKey, "off"); err != nil {
		t.Fatal(err)
	}
	if err = f.sessions.Prompt(v.ID, "alterar"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	path := filepath.Join(f.repo, "planned.txt")
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("implemented without approval: %v", err)
	}
	if err = f.sessions.Prompt(v.ID, "pode implementar"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "done" {
		t.Fatalf("approved change: %q %v", data, err)
	}
}
