package services

import (
	"testing"

	"luna/internal/core"
)

func TestOpenAgentMissingDriverClearsOpeningAndReturnsQueue(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "stuck", false, false)
	if err != nil {
		t.Fatal(err)
	}
	c := f.sessions.chat(v.ID)
	c.mu.Lock()
	c.queue = []core.Message{{Text: "queued msg"}}
	c.mu.Unlock()

	// Remove driver before openAgent runs.
	delete(f.sessions.agents.Chats, core.AgentClaudeACP)
	_, err = f.sessions.openAgent(v, c, "", "", false)
	if err != core.ErrAgentNotFound {
		t.Fatalf("openAgent err = %v, want ErrAgentNotFound", err)
	}
	c.mu.Lock()
	opening := c.opening
	qlen := len(c.queue)
	c.mu.Unlock()
	if opening != nil {
		t.Fatal("c.opening was not cleared after missing driver error")
	}
	if qlen != 0 {
		t.Fatalf("queue not drained on openAgent failure, len = %d", qlen)
	}
	if got := f.rec.statusOf(v.ID); got != core.StatusError {
		t.Fatalf("status = %q, want %q", got, core.StatusError)
	}
}

func TestHistoryPageIncludesInProgressTools(t *testing.T) {
	f := newFixture(t, "true")
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "tools", false, false)
	if err != nil {
		t.Fatal(err)
	}
	// Persist initial tool state to SQLite.
	initial := core.Item{Seq: 0, Rev: 1, Type: core.ItemTool, ToolID: "t1", Title: "Read", Status: "running", Output: "part1"}
	if err := f.sessions.store.PutItem(v.ID, initial, now()); err != nil {
		t.Fatal(err)
	}
	// Simulate throttled in-memory update not yet persisted to SQLite.
	c := f.sessions.chat(v.ID)
	c.mu.Lock()
	updated := initial
	updated.Rev = 2
	updated.Output = "part1+part2"
	c.tools["t1"] = &updated
	c.unsavedTools["t1"] = true
	c.mu.Unlock()

	page, err := f.sessions.HistoryPage(v.ID, 0, 40)
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 1 || page.Items[0].Output != "part1+part2" {
		t.Fatalf("HistoryPage returned stale tool output: %+v", page.Items)
	}
}
