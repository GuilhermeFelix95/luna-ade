package services

import (
	"context"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// setTimeout limits how long the agent has to change the model or the effort.
const setTimeout = 30 * time.Second

func (s *Sessions) remembered(agentID, kind string) string {
	// A failed read only means the agent's default is used.
	value, _ := s.store.Setting(agentID + "_" + kind)
	return value
}

// restore applies the user's last model and effort for the agent. What it no
// longer offers is left at its default.
func (s *Sessions) restore(ctx context.Context, agentID string, conv drivers.Conversation) {
	for _, kind := range []string{core.KindModel, core.KindEffort} {
		if value := s.remembered(agentID, kind); value != "" {
			_ = conv.SetOption(ctx, kind, value)
		}
	}
}

// openConv is the session's running conversation with that agent, if any.
func (s *Sessions) openConv(agentID, sessionID string) drivers.Conversation {
	if sessionID == "" {
		return nil
	}
	c := s.chat(sessionID)
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.agent != agentID {
		return nil // the provider changed and the old one has not stopped yet
	}
	return c.conv
}

// Options returns what the agent offers. With the session's agent running, it is
// what that conversation uses; otherwise, what the next one would use.
func (s *Sessions) Options(agentID, sessionID string) (core.ModelOptions, error) {
	if conv := s.openConv(agentID, sessionID); conv != nil {
		return conv.Options(), nil
	}
	p, err := s.probe(agentID)
	return p.Options, err
}

// Choose changes the model or the effort, of the running conversation too, and
// remembers it for the agent. It returns the options that follow.
func (s *Sessions) Choose(agentID, sessionID, kind, value string) (core.ModelOptions, error) {
	if kind != core.KindModel && kind != core.KindEffort {
		return core.ModelOptions{}, core.ErrNotFound
	}
	var c *chat
	if sessionID != "" {
		c = s.chat(sessionID)
		c.open.Lock() // not while the agent is opening
		defer c.open.Unlock()
		defer func() {
			c.mu.Lock()
			if !c.busy && c.conv != nil {
				s.restLater(sessionID, c)
			}
			c.mu.Unlock()
		}()
	}
	conv := s.openConv(agentID, sessionID)
	busy := false
	if c != nil {
		c.mu.Lock()
		busy = c.busy
		c.mu.Unlock()
	}
	current := s.remembered(agentID, core.KindModel)
	if conv != nil {
		current = conv.Options().Model
		// Never mutate an active ACP conversation mid-turn: defer until the
		// next turn so SetSessionConfigOption/SetSessionMode cannot kill it.
		if !busy {
			ctx, cancel := context.WithTimeout(context.Background(), setTimeout)
			defer cancel()
			if err := conv.SetOption(ctx, kind, value); err != nil {
				return core.ModelOptions{}, err
			}
			// The new model may have reset the effort the user wants.
			if effort := s.remembered(agentID, core.KindEffort); kind == core.KindModel && effort != "" {
				_ = conv.SetOption(ctx, core.KindEffort, effort)
			}
		}
	}
	if err := s.store.SetSetting(agentID+"_"+kind, value); err != nil {
		return core.ModelOptions{}, err
	}
	// Another model gets a new conversation, not the whole history again.
	// If busy, also mark stale for effort changes so the next turn applies it.
	if c != nil && ((kind == core.KindModel && value != current) || (busy && conv != nil)) {
		if kind == core.KindModel && value != current {
			if err := s.forget(sessionID, c); err != nil {
				return core.ModelOptions{}, err
			}
		} else {
			c.mu.Lock()
			c.stale = true
			c.mu.Unlock()
		}
	}
	if conv != nil {
		opts := conv.Options()
		if busy {
			if kind == core.KindModel {
				opts.Model = value
			} else {
				opts.Effort = value
			}
		}
		return opts, nil
	}
	p, err := s.probe(agentID)
	return p.Options, err
}
