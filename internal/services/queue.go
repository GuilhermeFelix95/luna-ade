package services

import (
	"slices"

	"luna/internal/core"
)

// Messages written while the agent works wait here, in memory only, and go one
// per turn. When a turn fails they are handed back to the user instead.

// enqueue must be called with c.mu held.
func (s *Sessions) enqueue(id string, c *chat, m core.Message) {
	c.queue = append(c.queue, m)
	s.sink.Queue(id, texts(c.queue))
}

func texts(queue []core.Message) []string {
	all := []string{}
	for _, m := range queue {
		all = append(all, m.Text)
	}
	return all
}

// giveBack returns unsent messages to the message box. c.mu must be held.
func (s *Sessions) giveBack(id string, c *chat, first ...core.Message) {
	unsent := append(first, c.queue...)
	if len(unsent) == 0 {
		return
	}
	c.queue = nil
	s.sink.Queue(id, []string{})
	s.sink.Returned(id, unsent)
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
	m := c.queue[0]
	c.queue = c.queue[1:]
	s.sink.Queue(id, texts(c.queue))
	c.mu.Unlock()

	if err := s.deliver(id, c, m); err != nil {
		c.mu.Lock()
		defer c.mu.Unlock()
		s.save(id, c.add(core.Item{Type: core.ItemError, Text: err.Error()}))
		s.giveBack(id, c, m)
	}
}

// Queue returns the messages waiting for their turn.
func (s *Sessions) Queue(id string) []string {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	return texts(c.queue)
}

// Unqueue drops a waiting message. The text must match: the queue may have
// moved since the user saw it.
func (s *Sessions) Unqueue(id string, index int, text string) {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	if index < 0 || index >= len(c.queue) || c.queue[index].Text != text {
		return
	}
	for _, f := range c.queue[index].Files {
		_ = s.Detach(f.ID) // one already sent stays with the session
	}
	c.queue = slices.Delete(c.queue, index, index+1)
	s.sink.Queue(id, texts(c.queue))
}
