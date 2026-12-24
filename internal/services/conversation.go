package services

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// emitEvery limits how often a streaming message is sent to the UI.
const emitEvery = 80 * time.Millisecond

const keyRefused = "A chave de API foi recusada. Confira em Configurações."

const loginRefused = "O agente recusou o login. Entre de novo no terminal (codex login ou opencode auth login)."

const notResumed = "A conversa anterior não pôde ser retomada: o agente não se lembra dela."

// chat is the conversation of one session while Luna runs.
type chat struct {
	open sync.Mutex // serializes opening and closing the agent

	mu      sync.Mutex // guards the fields below
	conv    drivers.Conversation
	done    chan struct{}      // closed when the consumer returns
	opening context.CancelFunc // cancels an opening in progress
	busy    bool               // a turn is running
	next    int                // seq of the next item
	stream  *core.Item         // message or thought still growing
	dirty   bool               // stream changed since it was last sent
	plan    *core.Item
	tools   map[string]*core.Item
	pending map[string]*core.Item // approvals by request id
}

func (s *Sessions) chat(id string) *chat {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.chats[id]
	if c == nil {
		c = &chat{tools: map[string]*core.Item{}, pending: map[string]*core.Item{}}
		s.chats[id] = c
	}
	return c
}

// add gives item its place in the conversation. c.mu must be held.
func (c *chat) add(item core.Item) *core.Item {
	item.Seq = c.next
	c.next++
	return &item
}

// save persists and sends an item. c.mu must be held.
func (s *Sessions) save(id string, item *core.Item) {
	item.Rev++
	// A failed write loses history, not the live conversation.
	_ = s.store.PutItem(id, *item, now())
	s.sink.Item(id, *item)
}

// flush stores the streaming item, which stops growing. c.mu must be held.
func (s *Sessions) flush(id string, c *chat) {
	if c.stream != nil {
		s.save(id, c.stream)
		c.stream, c.dirty = nil, false
	}
}

// Prompt sends the user's message, opening the agent first if needed.
func (s *Sessions) Prompt(id, text string) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	c := s.chat(id)
	c.open.Lock()
	defer c.open.Unlock()
	v, p, err := s.load(id)
	if err != nil {
		return err
	}
	switch {
	case s.agents.Chats[v.AgentID] == nil:
		return core.ErrAgentNotFound
	case p.TrustedAt == 0:
		return core.ErrUntrusted
	case !s.owns(v.Worktree):
		return core.ErrOutsidePath
	}

	c.mu.Lock()
	conv, busy := c.conv, c.busy
	c.mu.Unlock()
	if busy {
		return core.ErrBusy
	}
	if conv == nil {
		if conv, err = s.openAgent(v, c); err != nil || conv == nil {
			return err
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	s.save(id, c.add(core.Item{Type: core.ItemUser, Text: text}))
	c.busy = true
	s.setStatus(id, core.StatusRunning, 0)
	conv.Prompt(text)
	return nil
}

// openAgent must be called with c.open held. A nil conversation and no error
// means the user cancelled.
func (s *Sessions) openAgent(v core.Session, c *chat) (drivers.Conversation, error) {
	// Only the Claude conversation is paid with the key Luna keeps.
	var key string
	if v.AgentID == core.AgentClaudeACP {
		var err error
		if key, err = s.agents.Keys.Get(); err != nil {
			return nil, err
		}
		if key == "" {
			return nil, core.ErrAuthRequired
		}
	}
	ref, err := s.store.AgentRef(v.ID)
	if err != nil {
		return nil, err
	}
	items, err := s.store.Items(v.ID)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	c.mu.Lock()
	c.opening = cancel
	if len(items) > 0 {
		c.next = items[len(items)-1].Seq + 1
	}
	c.mu.Unlock()
	s.setStatus(v.ID, core.StatusStarting, 0)

	conv, err := s.agents.Chats[v.AgentID].Open(ctx, drivers.ConversationConfig{
		Dir: v.Worktree, APIKey: key, ResumeID: ref, AllowAll: v.AllowAll,
	})
	if v.AgentID != core.AgentClaudeACP && errors.Is(err, core.ErrAuthRequired) {
		err = core.ErrLoginRequired
	}
	cancelled := errors.Is(ctx.Err(), context.Canceled)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.opening = nil
	if err == nil && cancelled {
		_ = conv.Stop()
	}
	if cancelled {
		s.setStatus(v.ID, core.StatusIdle, 0)
		return nil, nil
	}
	if err != nil {
		s.setStatus(v.ID, core.StatusError, -1)
		return nil, err
	}
	if err := s.store.SetAgentRef(v.ID, conv.Ref()); err != nil {
		_ = conv.Stop()
		return nil, err
	}
	if ref != "" && !conv.Resumed() {
		s.save(v.ID, c.add(core.Item{Type: core.ItemError, Text: notResumed}))
	}
	c.conv, c.done = conv, make(chan struct{})
	go s.consume(v, c, conv, c.done)
	return conv, nil
}

// consume turns the agent's events into conversation items.
func (s *Sessions) consume(v core.Session, c *chat, conv drivers.Conversation, done chan struct{}) {
	defer close(done)
	id := v.ID
	var tick <-chan time.Time
	code := -1 // the exit event may be dropped when Luna stops the agent
	events := conv.Events()
	for {
		select {
		case ev, ok := <-events:
			if !ok {
				c.mu.Lock()
				s.ended(id, c, code)
				c.mu.Unlock()
				return
			}
			if exit, isExit := ev.(drivers.Exit); isExit {
				code = exit.Code
				continue
			}
			c.mu.Lock()
			if end, ok := ev.(drivers.TurnEnd); ok && errors.Is(end.Err, core.ErrAuthRequired) {
				refused := keyRefused
				if v.AgentID != core.AgentClaudeACP {
					refused = loginRefused
				}
				ev = drivers.TurnEnd{Err: errors.New(refused)}
			}
			s.apply(id, c, ev)
			if c.dirty && tick == nil {
				tick = time.After(emitEvery)
			}
			c.mu.Unlock()
		case <-tick:
			tick = nil
			c.mu.Lock()
			if c.dirty {
				c.stream.Rev++
				c.dirty = false
				s.sink.Item(id, *c.stream)
			}
			c.mu.Unlock()
		}
	}
}

// apply must be called with c.mu held.
func (s *Sessions) apply(id string, c *chat, ev drivers.Event) {
	switch e := ev.(type) {
	case drivers.Text:
		kind := core.ItemMessage
		if e.Thought {
			kind = core.ItemThought
		}
		if c.stream == nil || c.stream.Type != kind {
			s.flush(id, c)
			c.stream = c.add(core.Item{Type: kind})
		}
		c.stream.Text += e.Text
		c.dirty = true
	case drivers.ToolCall:
		s.flush(id, c)
		item := c.tools[e.ID]
		if item == nil {
			item = c.add(core.Item{Type: core.ItemTool, ToolID: e.ID})
			c.tools[e.ID] = item
		}
		if e.Title != "" {
			item.Title = e.Title
		}
		if e.Status != "" {
			item.Status = e.Status
		}
		s.save(id, item)
	case drivers.Plan:
		s.flush(id, c)
		if c.plan == nil {
			c.plan = c.add(core.Item{Type: core.ItemPlan})
		}
		c.plan.Entries = e.Entries
		s.save(id, c.plan)
	case drivers.Permission:
		s.flush(id, c)
		item := c.add(core.Item{Type: core.ItemApproval, RequestID: e.RequestID,
			Title: e.Title, Text: e.Detail, Options: e.Options})
		c.pending[e.RequestID] = item
		s.save(id, item)
		s.setStatus(id, core.StatusWaiting, 0)
	case drivers.TurnEnd:
		s.endTurn(id, c)
		if e.Err != nil {
			s.save(id, c.add(core.Item{Type: core.ItemError, Text: e.Err.Error()}))
		}
		s.setStatus(id, core.StatusIdle, 0)
	}
}

// ended records that the agent process is gone. c.mu must be held.
func (s *Sessions) ended(id string, c *chat, code int) {
	interrupted := c.busy
	s.endTurn(id, c)
	c.conv = nil
	if interrupted {
		s.save(id, c.add(core.Item{Type: core.ItemError, Text: "O agente encerrou no meio da resposta."}))
	}
	s.setStatus(id, core.StatusExited, code)
}

// endTurn must be called with c.mu held.
func (s *Sessions) endTurn(id string, c *chat) {
	s.flush(id, c)
	s.cancelPending(id, c)
	c.busy, c.plan = false, nil
}

func (s *Sessions) cancelPending(id string, c *chat) {
	for request, item := range c.pending {
		item.Resolved = true
		s.save(id, item)
		delete(c.pending, request)
	}
}

// Respond answers a permission request with one of the agent's options.
func (s *Sessions) Respond(id, requestID, optionID string) error {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	item := c.pending[requestID]
	if item == nil || c.conv == nil {
		return core.ErrNotFound
	}
	if err := c.conv.Respond(requestID, optionID); err != nil {
		return err
	}
	item.Resolved, item.Answer = true, optionID
	delete(c.pending, requestID)
	s.save(id, item)
	if len(c.pending) == 0 {
		s.setStatus(id, core.StatusRunning, 0)
	}
	return nil
}

// Cancel ends the current turn, or the opening of the agent. Pending approvals
// are answered as cancelled.
func (s *Sessions) Cancel(id string) error {
	c := s.chat(id)
	c.mu.Lock()
	if c.opening != nil {
		c.opening()
	}
	conv, busy := c.conv, c.busy
	s.cancelPending(id, c)
	c.mu.Unlock()
	if conv == nil || !busy {
		return nil
	}
	return conv.Cancel()
}

// closeChat stops the session's agent. The agent cannot be opened again until
// the returned function is called.
func (s *Sessions) closeChat(id string) (release func()) {
	c := s.chat(id)
	c.mu.Lock()
	if c.opening != nil {
		c.opening()
	}
	c.mu.Unlock()
	c.open.Lock()
	c.mu.Lock()
	conv, done := c.conv, c.done
	c.mu.Unlock()
	if conv != nil {
		_ = conv.Stop()
		<-done
	}
	return c.open.Unlock
}

// History returns the session's conversation, including what is still growing.
func (s *Sessions) History(id string) ([]core.Item, error) {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	items, err := s.store.Items(id)
	if err != nil {
		return nil, err
	}
	for i := range items {
		// An approval left over from another run can no longer be answered.
		if items[i].Type == core.ItemApproval && c.pending[items[i].RequestID] == nil {
			items[i].Resolved = true
		}
	}
	if c.stream != nil {
		items = append(items, *c.stream)
	}
	return items, nil
}

// HasKey reports whether an API key is stored.
func (s *Sessions) HasKey() (bool, error) {
	key, err := s.agents.Keys.Get()
	return key != "", err
}

// SetKey stores or, if empty, removes the API key. Running agents are stopped
// so that none keeps the previous one.
func (s *Sessions) SetKey(key string) error {
	var err error
	if key = strings.TrimSpace(key); key == "" {
		err = s.agents.Keys.Delete()
	} else {
		err = s.agents.Keys.Set(key)
	}
	s.mu.Lock()
	ids := make([]string, 0, len(s.chats))
	for id := range s.chats {
		ids = append(ids, id)
	}
	s.mu.Unlock()
	for _, id := range ids {
		s.closeChat(id)()
	}
	return err
}
