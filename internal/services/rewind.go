package services

import (
	"encoding/json"
	"errors"

	"luna/internal/agent"
	"luna/internal/core"
)

// Rewind truncates a session's visible conversation and agent history back to
// the user message at seq, returning that message's text so the user can edit
// and re-send it from that point.
func (s *Sessions) Rewind(sessionID string, seq int) (string, error) {
	v, err := s.store.Session(sessionID)
	if err != nil {
		return "", err
	}
	c := s.chat(sessionID)
	c.open.Lock()
	defer c.open.Unlock()
	c.mu.Lock()
	if c.busy || c.opening != nil {
		c.mu.Unlock()
		return "", errors.New("pare a resposta antes de voltar na conversa")
	}
	c.mu.Unlock()

	items, err := s.store.Items(sessionID)
	if err != nil {
		return "", err
	}
	found := false
	userIndex := 0 // number of user messages strictly before seq
	var targetText string
	for _, it := range items {
		if it.Seq == seq {
			if it.Type != core.ItemUser {
				return "", errors.New("só é possível voltar para uma mensagem sua")
			}
			found = true
			targetText = it.Text
			break
		}
		if it.Seq < seq && it.Type == core.ItemUser {
			userIndex++
		}
	}
	if !found {
		return "", core.ErrNotFound
	}

	s.drop(sessionID)
	c.mu.Lock()
	conv, done := c.conv, c.done
	if conv != nil {
		c.resting = true
	}
	c.conv, c.done, c.stale = nil, nil, false
	c.mu.Unlock()
	if conv != nil {
		_ = conv.Stop()
		if done != nil {
			<-done
		}
	}

	if err := s.store.DeleteItemsFrom(sessionID, seq); err != nil {
		return "", err
	}
	if v.AgentID == core.AgentLuna {
		if err := s.rewindNativeHistory(sessionID, userIndex); err != nil {
			return "", err
		}
	} else {
		// Force next turn to rebuild context from remaining visible items.
		if err := s.store.SetAgentRef(sessionID, ""); err != nil {
			return "", err
		}
	}
	c.mu.Lock()
	c.next = seq
	c.guideKey = ""
	c.promptSystemKey = ""
	c.tools = map[string]*core.Item{}
	c.dirtyTools = map[string]bool{}
	c.unsavedTools = map[string]bool{}
	s.setContext(sessionID, c, core.ContextUsage{})
	c.mu.Unlock()
	s.setStatus(sessionID, core.StatusIdle, 0)
	return targetText, nil
}

// rewindNativeHistory trims the stored native agent history so only user turns
// before userIndex remain, preserving the leading system message. It also
// clears agy_conv and handles compacted histories safely.
func (s *Sessions) rewindNativeHistory(sessionID string, userIndex int) error {
	_ = s.store.SetNativeState(sessionID, "agy_conv", "")
	raw, err := s.store.NativeState(sessionID, "history")
	if err != nil || raw == "" {
		return err
	}
	var history []agent.Message
	if err := json.Unmarshal([]byte(raw), &history); err != nil {
		return nil
	}
	seen := 0
	cut := -1
	for i, m := range history {
		if m.Role == "user" {
			if seen == userIndex {
				cut = i
				break
			}
			seen++
		}
	}
	// If compaction removed earlier user turns, history no longer aligns with
	// visible events: drop stored history so the next turn starts cleanly.
	if cut < 0 {
		return s.store.SetNativeState(sessionID, "history", "")
	}
	trimmed := history[:cut]
	if len(trimmed) == 0 {
		return s.store.SetNativeState(sessionID, "history", "")
	}
	data, err := json.Marshal(trimmed)
	if err != nil {
		return err
	}
	return s.store.SetNativeState(sessionID, "history", string(data))
}
