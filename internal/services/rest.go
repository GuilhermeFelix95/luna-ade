package services

import "time"

// An agent with nothing to do is stopped to give back its memory; the next
// message opens it again where it was.

// restLater arms the chat's clock. c.mu must be held.
func (s *Sessions) restLater(id string, c *chat) {
	if c.rest != nil {
		c.rest.Stop()
	}
	conv := c.conv
	if conv == nil {
		return
	}
	after := s.spareRest
	if !conv.CanResume() {
		after = s.longRest
	}
	c.rest = time.AfterFunc(after, func() {
		if !c.open.TryLock() {
			// Another operation (Choose, Switch, etc.) holds c.open: re-arm so
			// idle hibernation is not silently lost.
			c.mu.Lock()
			if c.conv == conv {
				s.restLater(id, c)
			}
			c.mu.Unlock()
			return
		}
		defer c.open.Unlock()
		c.mu.Lock()
		if c.conv != conv || c.busy || len(c.queue) > 0 || len(c.pending) > 0 {
			c.mu.Unlock()
			return
		}
		c.resting = true
		done := c.done
		c.mu.Unlock()
		// One that cannot resume is given the history instead, like a new agent.
		if !conv.CanResume() {
			_ = s.store.SetAgentRef(id, "")
		}
		_ = conv.Stop()
		<-done
	})
}
