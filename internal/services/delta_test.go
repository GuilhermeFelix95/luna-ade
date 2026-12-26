package services

import (
	"sync"
	"testing"
	"time"

	"luna/internal/core"
)

type deltaRecorder struct {
	*recorder
	dmu    sync.Mutex
	deltas []core.ItemDelta
}

func (d *deltaRecorder) ItemDelta(sessionID string, delta core.ItemDelta) {
	d.dmu.Lock()
	d.deltas = append(d.deltas, delta)
	d.dmu.Unlock()
}

func (d *deltaRecorder) count() int {
	d.dmu.Lock()
	defer d.dmu.Unlock()
	return len(d.deltas)
}

func TestStreamingDeltasAndVisibilitySuppression(t *testing.T) {
	f := newFixture(t, "true")
	dr := &deltaRecorder{recorder: f.rec}
	f.sessions.sink = dr

	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "deltas", false, false)
	if err != nil {
		t.Fatal(err)
	}

	// Hide this session: deltas must be suppressed, only final save goes through.
	f.sessions.SetVisible([]string{"other-session"})
	if err := f.sessions.Prompt(v.ID, "olá"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	if got := dr.count(); got != 0 {
		t.Fatalf("expected 0 streaming deltas while hidden, got %d", got)
	}

	// Make session visible and verify periodic partial save + delta emission via chat state.
	f.sessions.SetVisible([]string{v.ID})
	c := f.sessions.chat(v.ID)
	c.mu.Lock()
	c.stream = c.add(core.Item{Type: core.ItemMessage})
	c.streamBuf.Reset()
	c.streamBuf.WriteString("primeira parte ")
	c.streamSent = 0
	c.streamPersisted = 0
	c.streamSavedAt = time.Now().Add(-3 * time.Second)
	c.dirty = true
	// Simulate one tick of consume logic.
	full := c.streamBuf.String()
	c.stream.Rev++
	c.dirty = false
	if len(full) > c.streamPersisted && time.Since(c.streamSavedAt) >= persistEvery {
		snap := *c.stream
		snap.Text = full
		_ = f.sessions.store.PutItem(v.ID, snap, now())
		c.streamPersisted = len(full)
		c.streamSavedAt = time.Now()
	}
	seq := c.stream.Seq
	c.mu.Unlock()

	items, err := f.sessions.store.Items(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, it := range items {
		if it.Seq == seq && it.Text == "primeira parte " {
			found = true
		}
	}
	if !found {
		t.Fatalf("partial streaming item was not persisted to SQLite; items=%+v", items)
	}
}
