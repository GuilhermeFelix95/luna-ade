package services

// Refresh is called when an agent's program changed: its lists are asked again,
// and running conversations resume on the new program at their next message.
func (s *Sessions) Refresh(agentID string) {
	s.forgetCatalog(agentID)

	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.chats {
		c.mu.Lock()
		if c.conv != nil && c.agent == agentID {
			c.agent, c.stale = "", true
		}
		c.mu.Unlock()
	}
}
