package services

import (
	"slices"

	"luna/internal/core"
)

// Messages written while the agent works wait here, in memory only, and go one
// per turn. When a turn fails they are handed back to the user instead.

// enqueue must be called with c.mu held.
func (s *Sessions) enqueue(id string, c *chat, text string) {
	c.queue = append(c.queue, text)
	s.sink.Queue(id, slices.Clone(c.queue))
}

// giveBack returns unsent messages to the message box. c.mu must be held.
func (s *Sessions) giveBack(id string, c *chat, first ...string) {
	texts := append(first, c.queue...)
	if len(texts) == 0 {
		return
	}
	c.queue = nil
	s.sink.Queue(id, []string{})
	s.sink.Returned(id, texts)
}

// next sends the oldest queued message, after a turn that ended well.
func (s *Sessions) next(id string, c *chat) {
	c.open.Lock()
	defer c.open.Unlock()
	c.mu.Lock()
	if c.busy || len(c.queue) == 0 {
		c.mu.Unlock()
		return
	}
	text := c.queue[0]
	c.queue = c.queue[1:]
	s.sink.Queue(id, slices.Clone(c.queue))
	c.mu.Unlock()

	if err := s.deliver(id, c, text); err != nil {
		c.mu.Lock()
		defer c.mu.Unlock()
		s.save(id, c.add(core.Item{Type: core.ItemError, Text: err.Error()}))
		s.giveBack(id, c, text)
	}
}

// Queue returns the messages waiting for their turn.
func (s *Sessions) Queue(id string) []string {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string{}, c.queue...)
}

// Unqueue drops a waiting message. The text must match: the queue may have
// moved since the user saw it.
func (s *Sessions) Unqueue(id string, index int, text string) {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	if index < 0 || index >= len(c.queue) || c.queue[index] != text {
		return
	}
	c.queue = slices.Delete(c.queue, index, index+1)
	s.sink.Queue(id, slices.Clone(c.queue))
}
