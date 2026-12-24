package services

import (
	"context"
	"errors"
	"os"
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

func (s *Sessions) openConv(sessionID string) drivers.Conversation {
	if sessionID == "" {
		return nil
	}
	c := s.chat(sessionID)
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.conv
}

// Options returns what the agent offers. With the session's agent running, it is
// what that conversation uses; otherwise, what the next one would use.
func (s *Sessions) Options(agentID, sessionID string) (core.ModelOptions, error) {
	if conv := s.openConv(sessionID); conv != nil {
		return conv.Options(), nil
	}
	return s.probe(agentID)
}

// probe opens the agent in an empty folder, only to read its lists, and keeps
// the answer while Luna runs. No prompt is sent.
func (s *Sessions) probe(agentID string) (core.ModelOptions, error) {
	agent := s.agents.Chats[agentID]
	if agent == nil {
		return core.ModelOptions{}, core.ErrAgentNotFound
	}
	s.probing.Lock() // one agent at a time: each one is a whole process
	defer s.probing.Unlock()
	// The model decides which effort levels exist.
	key := agentID + " " + s.remembered(agentID, core.KindModel)
	o, ok := s.probed[key]
	if !ok {
		var err error
		if o, err = s.ask(agentID, agent); err != nil {
			return o, err
		}
		s.probed[key] = o
	}
	effort := s.remembered(agentID, core.KindEffort)
	for _, e := range o.Efforts {
		if e.ID == effort {
			o.Effort = effort
		}
	}
	return o, nil
}

func (s *Sessions) ask(agentID string, agent drivers.Converser) (core.ModelOptions, error) {
	dir, err := os.MkdirTemp("", "luna-options-")
	if err != nil {
		return core.ModelOptions{}, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	ctx := context.Background()
	conv, err := agent.Open(ctx, drivers.ConversationConfig{Dir: dir})
	if errors.Is(err, core.ErrAuthRequired) {
		err = core.ErrLoginRequired
	}
	if err != nil {
		return core.ModelOptions{}, err
	}
	defer func() { _ = conv.Stop() }()
	ctx, cancel := context.WithTimeout(ctx, setTimeout)
	defer cancel()
	s.restore(ctx, agentID, conv)
	return conv.Options(), nil
}

// Choose changes the model or the effort, of the running conversation too, and
// remembers it for the agent. It returns the options that follow.
func (s *Sessions) Choose(agentID, sessionID, kind, value string) (core.ModelOptions, error) {
	if kind != core.KindModel && kind != core.KindEffort {
		return core.ModelOptions{}, core.ErrNotFound
	}
	conv := s.openConv(sessionID)
	if conv != nil {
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
	if err := s.store.SetSetting(agentID+"_"+kind, value); err != nil {
		return core.ModelOptions{}, err
	}
	if conv != nil {
		return conv.Options(), nil
	}
	return s.probe(agentID)
}
