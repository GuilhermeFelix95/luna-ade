package services

import (
	"slices"
	"strings"

	"luna/internal/core"
	"luna/internal/drivers"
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

// EditQueue replaces the text of a waiting message. The old text must match:
// the queue may have moved since the user saw it.
func (s *Sessions) EditQueue(id string, index int, oldText, newText string) {
	newText = strings.TrimSpace(newText)
	if newText == "" {
		return
	}
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	if index < 0 || index >= len(c.queue) || c.queue[index].Text != oldText {
		return
	}
	c.queue[index].Text = newText
	s.sink.Queue(id, texts(c.queue))
}

// PromoteQueue moves a waiting message to the front of the queue without
// cancelling the turn in progress. If the agent is already idle, it sends next.
func (s *Sessions) PromoteQueue(id string, index int, text string) {
	c := s.chat(id)
	c.mu.Lock()
	if index < 0 || index >= len(c.queue) || c.queue[index].Text != text {
		c.mu.Unlock()
		return
	}
	if index > 0 {
		m := c.queue[index]
		c.queue = slices.Delete(c.queue, index, index+1)
		c.queue = slices.Insert(c.queue, 0, m)
		s.sink.Queue(id, texts(c.queue))
	}
	idle := !c.busy && c.opening == nil
	c.mu.Unlock()
	if idle {
		go s.next(id, c)
	}
}

// SendNowQueue removes a waiting message from the queue and sends it to the
// running agent immediately without cancelling the turn in progress.
// Native drivers inject it between model steps (Steer); ACP drivers dispatch it
// concurrently and fall back to the front of the queue if the CLI rejects it.
func (s *Sessions) SendNowQueue(id string, index int, text string) {
	c := s.chat(id)
	c.mu.Lock()
	if index < 0 || index >= len(c.queue) || c.queue[index].Text != text {
		c.mu.Unlock()
		return
	}
	m := c.queue[index]
	c.queue = slices.Delete(c.queue, index, index+1)
	if c.opening != nil {
		// Agent is still starting up: put at the very front so it goes first.
		c.queue = slices.Insert(c.queue, 0, m)
		s.sink.Queue(id, texts(c.queue))
		c.mu.Unlock()
		return
	}
	s.sink.Queue(id, texts(c.queue))
	if !c.busy || c.conv == nil {
		c.queue = slices.Insert(c.queue, 0, m)
		s.sink.Queue(id, texts(c.queue))
		c.mu.Unlock()
		go s.next(id, c)
		return
	}
	conv := c.conv
	c.mu.Unlock()

	files, err := s.adopt(id, m.Files)
	if err != nil {
		c.mu.Lock()
		c.queue = slices.Insert(c.queue, 0, m)
		s.sink.Queue(id, texts(c.queue))
		s.save(id, c.add(core.Item{Type: core.ItemError, Text: err.Error()}))
		c.mu.Unlock()
		return
	}

	c.mu.Lock()
	if !c.busy || c.conv != conv {
		// Turn finished while adopting files: place at front and deliver normally.
		c.queue = slices.Insert(c.queue, 0, m)
		s.sink.Queue(id, texts(c.queue))
		idle := !c.busy && c.opening == nil
		c.mu.Unlock()
		if idle {
			go s.next(id, c)
		}
		return
	}
	if steerer, ok := conv.(interface {
		Steer(string, []drivers.File) bool
	}); ok && steerer.Steer(m.Text, files) {
		s.flush(id, c)
		s.save(id, c.add(core.Item{Type: core.ItemUser, Text: m.Text, Files: m.Files}))
		c.mu.Unlock()
		return
	}
	s.flush(id, c)
	s.save(id, c.add(core.Item{Type: core.ItemUser, Text: m.Text, Files: m.Files}))
	c.inFlight++
	c.steered = append(c.steered, m)
	c.mu.Unlock()
	conv.Prompt(m.Text, files)
}
