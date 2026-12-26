package services

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"strings"
	"sync"

	"luna/internal/core"
	"luna/internal/drivers"
)

// What an agent offers is saved, shown at once on the next run and asked again
// behind it (specs/dados.md).

// probed is what an agent offers before a session runs it.
type probed struct {
	Options  core.ModelOptions `json:"options"`
	Commands []savedCommand    `json:"commands"`
}

// savedCommand keeps Call, which the UI is not given.
type savedCommand struct{ Name, Description, Call string }

func (p probed) commands() []core.Command {
	out := make([]core.Command, len(p.Commands))
	for i, c := range p.Commands {
		out[i] = core.Command(c)
	}
	return out
}

// The model decides which effort levels exist.
func (s *Sessions) catalogKey(agentID string) string {
	return agentID + " " + s.remembered(agentID, core.KindModel)
}

// cached looks in memory, then in the database.
func (s *Sessions) cached(key string) (probed, bool) {
	s.catalog.Lock()
	defer s.catalog.Unlock()
	p, ok := s.probed[key]
	if ok {
		return p, true
	}
	saved, err := s.store.Setting("catalog " + key)
	if err != nil || saved == "" || json.Unmarshal([]byte(saved), &p) != nil || len(p.Options.Models) == 0 {
		return probed{}, false
	}
	s.probed[key] = p
	return p, true
}

// probe returns what the agent offers: what is known at once, asking the agent
// only when nothing is.
func (s *Sessions) probe(agentID string) (probed, error) {
	if s.chatDriver(agentID) == nil {
		return probed{}, core.ErrAgentNotFound
	}
	p, ok := s.cached(s.catalogKey(agentID))
	if !ok {
		var err error
		if p, err = s.ask(agentID); err != nil {
			return p, err
		}
	} else {
		s.revalidate(agentID)
	}
	effort := s.remembered(agentID, core.KindEffort)
	for _, e := range p.Options.Efforts {
		if e.ID == effort {
			p.Options.Effort = effort
		}
	}
	return p, nil
}

// Warm asks every agent once, behind the window that is already open.
func (s *Sessions) Warm() {
	for agentID := range s.agents.Chats {
		s.revalidate(agentID)
	}
}

// revalidate asks the agent again, once per run, and tells the UI of a change.
func (s *Sessions) revalidate(agentID string) {
	key := s.catalogKey(agentID)
	s.catalog.Lock()
	defer s.catalog.Unlock()
	if s.asked[key] || s.ctx.Err() != nil {
		return
	}
	s.asked[key] = true
	s.background.Go(func() {
		before, known := s.cached(key)
		// A failure keeps what was saved.
		after, err := s.ask(agentID)
		if err == nil && known && !reflect.DeepEqual(before, after) && s.OnCatalog != nil {
			s.OnCatalog(agentID)
		}
	})
}

func (s *Sessions) probeLock(agentID string) *sync.Mutex {
	s.probeMu.Lock()
	defer s.probeMu.Unlock()
	m := s.probing[agentID]
	if m == nil {
		m = &sync.Mutex{}
		s.probing[agentID] = m
	}
	return m
}

// ask opens the agent in an empty folder, only to read its lists, and saves
// them. No prompt is sent.
func (s *Sessions) ask(agentID string) (probed, error) {
	mu := s.probeLock(agentID)
	mu.Lock() // one probe at a time per agent
	defer mu.Unlock()
	key := s.catalogKey(agentID)
	s.catalog.Lock()
	p, fresh := s.probed[key], s.fresh[key]
	s.catalog.Unlock()
	if fresh {
		return p, nil // asked while waiting
	}
	driver := s.chatDriver(agentID)
	if driver == nil {
		return probed{}, core.ErrAgentNotFound
	}
	p, err := s.open(agentID, driver)
	if err != nil {
		return p, err
	}
	if len(p.Options.Models) == 0 {
		return p, nil
	}
	s.catalog.Lock()
	s.probed[key], s.fresh[key], s.asked[key] = p, true, true
	s.catalog.Unlock()
	saved, err := json.Marshal(p)
	if err == nil {
		err = s.store.SetSetting("catalog "+key, string(saved))
	}
	return p, err
}

func (s *Sessions) open(agentID string, agent drivers.Converser) (probed, error) {
	dir, err := os.MkdirTemp("", "luna-options-")
	if err != nil {
		return probed{}, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	conv, err := agent.Open(s.ctx, drivers.ConversationConfig{Dir: dir})
	if errors.Is(err, core.ErrAuthRequired) {
		err = core.ErrLoginRequired
	}
	if err != nil {
		return probed{}, err
	}
	defer func() { _ = conv.Stop() }()
	ctx, cancel := context.WithTimeout(s.ctx, setTimeout)
	defer cancel()
	s.restore(ctx, agentID, conv)
	p := probed{Options: conv.Options()}
	for _, c := range commandsOf(conv) {
		p.Commands = append(p.Commands, savedCommand(c))
	}
	return p, nil
}

// forgetCatalog has the agent asked again, keeping what is shown meanwhile.
func (s *Sessions) forgetCatalog(agentID string) {
	s.catalog.Lock()
	for key := range s.probed {
		if len(key) > len(agentID) && key[:len(agentID)+1] == agentID+" " {
			delete(s.asked, key)
			delete(s.fresh, key)
		}
	}
	s.catalog.Unlock()
	s.revalidate(agentID)
}

// learnCatalog updates the catalog cache from an already open conversation,
// avoiding an extra probe process when the options are not yet fresh.
func (s *Sessions) learnCatalog(agentID string, conv drivers.Conversation) {
	opts := conv.Options()
	if len(opts.Models) == 0 {
		return
	}
	key := s.catalogKey(agentID)
	s.catalog.Lock()
	if s.fresh[key] {
		s.catalog.Unlock()
		return
	}
	before, had := s.probed[key]
	p := probed{Options: opts, Commands: before.Commands}
	s.probed[key], s.fresh[key], s.asked[key] = p, true, true
	s.catalog.Unlock()
	if saved, err := json.Marshal(p); err == nil {
		_ = s.store.SetSetting("catalog "+key, string(saved))
	}
	if had && !reflect.DeepEqual(before.Options, p.Options) && s.OnCatalog != nil {
		s.OnCatalog(agentID)
	}
}

// InvalidateCatalog discards cached options after local provider settings change.
func (s *Sessions) InvalidateCatalog(agentID string) {
	mu := s.probeLock(agentID)
	mu.Lock()
	defer mu.Unlock()
	s.catalog.Lock()
	keys := make([]string, 0)
	for key := range s.probed {
		if strings.HasPrefix(key, agentID+" ") {
			keys = append(keys, key)
			delete(s.probed, key)
			delete(s.asked, key)
			delete(s.fresh, key)
		}
	}
	key := s.catalogKey(agentID)
	keys = append(keys, key)
	s.catalog.Unlock()
	for _, key := range keys {
		_ = s.store.SetSetting("catalog "+key, "")
	}
	if s.OnCatalog != nil {
		s.OnCatalog(agentID)
	}
}
