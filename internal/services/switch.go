package services

import "luna/internal/core"

// forget leaves the session's agent conversation behind: the next message opens
// a new one, which is given the history. c.open must be held.
func (s *Sessions) forget(id string, c *chat) error {
	if err := s.store.SetAgentRef(id, ""); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.stale = c.conv != nil
	s.setContext(id, c, core.ContextUsage{}) // the next conversation starts empty
	return nil
}

// Switch changes the provider of a conversation, from the next message on. A
// turn in progress goes on until it ends.
func (s *Sessions) Switch(id, agentID string) error {
	c := s.chat(id)
	c.open.Lock() // not while the agent is opening
	defer c.open.Unlock()
	v, err := s.store.Session(id)
	if err != nil {
		return err
	}
	if !core.IsConversation(v.AgentID) || s.agents.Chats[agentID] == nil {
		return core.ErrAgentNotFound
	}
	if v.AgentID == agentID {
		return nil
	}
	if err := s.store.SetAgent(id, agentID); err != nil {
		return err
	}
	return s.forget(id, c)
}
