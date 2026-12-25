package services

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/drivers"
)

// emitEvery limits how often a streaming message is sent to the UI.
const emitEvery = 80 * time.Millisecond

const loginRefused = "O agente recusou o login. Entre de novo no terminal (claude auth login, codex login ou opencode auth login)."

const notResumed = "A conversa anterior não pôde ser retomada: o agente não se lembra dela."

// chat is the conversation of one session while Luna runs.
type chat struct {
	open sync.Mutex // serializes opening and closing the agent

	mu              sync.Mutex // guards the fields below
	conv            drivers.Conversation
	agent           string // provider of conv
	stale           bool   // conv is replaced before the next message
	browser         string // browser address conv was opened with
	question        string // luna-question MCP URL conv was opened with
	guideKey        string // last Planejamento guide injected into conv (keeps prompt prefix cached)
	promptSystemKey string // last luna-prompt-system key injected into conv
	planAuto        bool
	done            chan struct{}      // closed when the consumer returns
	opening         context.CancelFunc // cancels an opening in progress
	busy            bool               // a turn is running
	queue           []core.Message     // waiting for the turn to end
	next            int                // seq of the next item
	stream          *core.Item         // message or thought still growing
	msgID           string             // message of the agent stream belongs to
	dirty           bool               // stream changed since it was last sent
	plan            *core.Item
	tools           map[string]*core.Item
	pending         map[string]*core.Item // approvals by request id
	context         core.ContextUsage     // as last reported; not stored
	rest            *time.Timer           // stops an agent with nothing to do
	resting         bool                  // conv is being stopped for that, quietly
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
	item.Seq, item.At = c.next, now()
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

// Prompt sends the user's message, opening the agent first if needed. While a
// turn runs the message waits for its end.
func (s *Sessions) Prompt(id, text string, files ...core.Attached) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	found, err := s.attached(id, text, files)
	if err != nil {
		return err
	}
	m := core.Message{Text: text, Files: found}
	c := s.chat(id)
	// Before c.open, which an opening agent holds for a while.
	c.mu.Lock()
	if c.busy || c.opening != nil || len(c.queue) > 0 {
		s.enqueue(id, c, m)
		c.mu.Unlock()
		return nil
	}
	c.mu.Unlock()
	c.open.Lock()
	defer c.open.Unlock()
	c.mu.Lock()
	if c.busy || len(c.queue) > 0 {
		s.enqueue(id, c, m)
		c.mu.Unlock()
		return nil
	}
	c.mu.Unlock()
	return s.deliver(id, c, m)
}

// deliver starts a turn with a message. c.open must be held and no turn running.
func (s *Sessions) deliver(id string, c *chat, m core.Message) error {
	text := m.Text
	v, p, err := s.load(id)
	if err != nil {
		return err
	}
	switch {
	case s.agents.Chats[v.AgentID] == nil:
		return core.ErrAgentNotFound
	case s.workdir(v, p) != nil:
		return core.ErrOutsidePath
	}

	// Before the agent is touched: a browser that fails leaves it as it was.
	browser, cancelled, err := s.browserFor(id, c, m)
	if err != nil || cancelled {
		return err
	}
	question, err := s.questionFor(id, m)
	if err != nil {
		return err
	}
	autoValue, err := s.store.Setting(planAutoImplKey)
	if err != nil {
		return err
	}
	planAuto := autoValue != "off"
	c.mu.Lock()
	conv, stale, done := c.conv, c.stale || c.browser != browser || c.question != question || (v.AgentID == core.AgentLuna && question != "" && c.planAuto != planAuto), c.done
	c.mu.Unlock()
	if conv != nil && stale {
		_ = conv.Stop()
		<-done
		conv = nil
	}
	var past []string
	if conv == nil {
		if past, err = s.past(id); err != nil {
			return err
		}
		if conv, err = s.openAgent(v, c, browser, question, planAuto); err != nil {
			return err
		}
		if conv == nil { // cancelled while opening: nothing was sent
			c.mu.Lock()
			defer c.mu.Unlock()
			s.giveBack(id, c, m)
			return nil
		}
	}

	if browser != "" {
		if err := s.store.SetSetting(browserSession+id, "on"); err != nil {
			return err
		}
	}
	files, err := s.adopt(id, m.Files)
	if err != nil {
		return err
	}
	sent := s.withGuide(text, expand(text, conv)) // may wait for the agent's commands
	if v.AgentID != core.AgentLuna {
		if psText, psKey := s.promptSystemForSessions(); psKey != "" {
			if !mentions(text, promptSystemCommand) && c.promptSystemKey != psKey {
				sent += "\n\n" + psText
			}
			c.promptSystemKey = psKey
		} else {
			c.promptSystemKey = ""
		}
	}
	if question != "" {
		guide := s.effectiveQuestionGuide()
		if !mentions(text, questionCommand) && c.guideKey != guide {
			sent += "\n\n" + guide
		}
		c.guideKey = guide
	} else {
		c.guideKey = ""
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	s.save(id, c.add(core.Item{Type: core.ItemUser, Text: text, Files: m.Files}))
	c.busy = true
	s.setStatus(id, core.StatusRunning, 0)
	conv.Prompt(sent, files, past...)
	return nil
}

// browserFor returns the address of the browser this message's agent gets, or
// "". Cancelled: the user stopped while it was opening, and has the message back.
func (s *Sessions) browserFor(id string, c *chat, m core.Message) (address string, cancelled bool, err error) {
	if s.Browser == nil {
		return "", false, nil
	}
	on, err := s.BrowserOn(id)
	if err != nil || (!on && !mentions(m.Text, browserCommand)) {
		return "", false, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	c.mu.Lock()
	c.opening = cancel
	c.mu.Unlock()
	address, err = s.Browser.Ready(ctx)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.opening = nil
	if errors.Is(ctx.Err(), context.Canceled) {
		s.giveBack(id, c, m)
		return "", true, nil
	}
	return address, false, err
}

// BrowserOn says the session's agent has the browser.
func (s *Sessions) BrowserOn(id string) (bool, error) {
	value, err := s.store.Setting(browserSession + id)
	return value == "on", err
}

// BrowserOff takes the browser from the session, from its next message on.
func (s *Sessions) BrowserOff(id string) error {
	return s.store.SetSetting(browserSession+id, "")
}

// past is the history a new agent conversation needs: none when the previous
// one is resumed, or nothing was said yet.
func (s *Sessions) past(id string) ([]string, error) {
	ref, err := s.store.AgentRef(id)
	if err != nil || ref != "" {
		return nil, err
	}
	items, err := s.store.Items(id)
	if text := handoff(items); err == nil && text != "" {
		return []string{text}, nil
	}
	return nil, err
}

// openAgent must be called with c.open held. A nil conversation and no error
// means the user cancelled.
func (s *Sessions) openAgent(v core.Session, c *chat, browser, question string, planAuto bool) (drivers.Conversation, error) {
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

	// The copy is prepared before its agent sees it; Parar stops this too.
	var conv drivers.Conversation
	ready, err := s.prepare(ctx, v)
	if err == nil {
		if ready != nil {
			c.mu.Lock()
			s.save(v.ID, c.add(prepItem(*ready)))
			c.mu.Unlock()
		}
		if conv = s.spareConversation(ctx, v, ref, browser, question); conv == nil {
			sysPrompt, _ := s.promptSystemForSessions()
			conv, err = s.agents.Chats[v.AgentID].Open(ctx, drivers.ConversationConfig{
				SessionID: v.ID, AttachmentDir: filepath.Join(s.ImageDir, v.ID), Dir: v.Worktree, ResumeID: ref, AllowAll: v.AllowAll, Browser: browser, Question: question, PlanAutoImplement: planAuto, SystemPrompt: sysPrompt,
			})
		}
	}
	if errors.Is(err, core.ErrAuthRequired) {
		err = core.ErrLoginRequired
	}
	if err == nil {
		s.restore(ctx, v.AgentID, conv)
	}
	cancelled := errors.Is(ctx.Err(), context.Canceled)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.opening = nil
	if err == nil && cancelled && conv != nil {
		_ = conv.Stop()
	}
	if cancelled {
		s.setStatus(v.ID, core.StatusIdle, 0)
		return nil, nil
	}
	if err != nil {
		s.setStatus(v.ID, core.StatusError, -1)
		s.notice(v.ID, NoticeError)
		s.giveBack(v.ID, c)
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
	c.agent, c.stale, c.browser, c.question, c.guideKey, c.resting, c.planAuto = v.AgentID, false, browser, question, "", false, planAuto
	go s.consume(v, c, conv, c.done)
	s.restLater(v.ID, c)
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
				ev = drivers.TurnEnd{Err: errors.New(loginRefused)}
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
	case drivers.Context:
		// A conversation about to be replaced no longer describes the session.
		if !c.stale && e.Usage.Size > 0 {
			s.setContext(id, c, e.Usage)
		}
	case drivers.Billing:
		s.sink.Billing(id, e.Usage)
	case drivers.Text:
		kind := core.ItemMessage
		if e.Thought {
			kind = core.ItemThought
		}
		other := e.ID != "" && c.msgID != "" && e.ID != c.msgID
		if c.stream == nil || c.stream.Type != kind || other {
			s.flush(id, c)
			c.stream = c.add(core.Item{Type: kind})
		}
		c.msgID = e.ID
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
		if e.Input != "" {
			item.Input = e.Input
		}
		if e.Output != "" {
			item.Output = e.Output
		}
		if len(e.Images) > 0 {
			item.Images = s.keepImages(id, item.Seq, e.Images)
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
		s.notice(id, NoticeAsk)
	case drivers.TurnEnd:
		s.endTurn(id, c)
		s.restLater(id, c)
		if e.Err != nil {
			s.save(id, c.add(core.Item{Type: core.ItemError, Text: e.Err.Error()}))
			s.giveBack(id, c)
		}
		s.setStatus(id, core.StatusIdle, 0)
		s.answered(id, e.Err != nil, len(c.queue))
		if len(c.queue) > 0 {
			go s.next(id, c) // it needs locks the consumer must not wait for
		}
	}
}

// setContext must be called with c.mu held.
func (s *Sessions) setContext(id string, c *chat, usage core.ContextUsage) {
	if c.context != usage {
		c.context = usage
		s.sink.Context(id, usage)
	}
}

// Context returns how full the session's context window is.
func (s *Sessions) Context(id string) core.ContextUsage {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.context
}

// ended records that the agent process is gone. c.mu must be held.
func (s *Sessions) ended(id string, c *chat, code int) {
	interrupted := c.busy
	s.endTurn(id, c)
	c.conv = nil
	if c.resting { // stopped by Luna for having nothing to do: nothing to say
		c.resting = false
		return
	}
	if interrupted {
		s.save(id, c.add(core.Item{Type: core.ItemError, Text: "O agente encerrou no meio da resposta."}))
		s.giveBack(id, c)
	}
	s.setStatus(id, core.StatusExited, code)
	if interrupted {
		s.notice(id, NoticeError)
	}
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
		if item.Type == core.ItemQuestion && s.questions != nil {
			s.questions.cancel(request)
		}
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
	s.drop(id)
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

// HistoryPage is one slice of a session's conversation ordered by ascending seq.
type HistoryPage struct {
	Items   []core.Item `json:"items"`
	HasMore bool        `json:"hasMore"`
}

// HistoryPage returns up to limit items before beforeSeq (or the latest when
// beforeSeq <= 0), including what is still growing on the initial page.
func (s *Sessions) HistoryPage(id string, beforeSeq, limit int) (HistoryPage, error) {
	if limit <= 0 {
		limit = 40
	} else if limit > 200 {
		limit = 200
	}
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	items, hasMore, err := s.store.ItemsPage(id, beforeSeq, limit)
	if err != nil {
		return HistoryPage{}, err
	}
	for i := range items {
		if items[i].Type == core.ItemApproval && c.pending[items[i].RequestID] == nil {
			items[i].Resolved = true
		}
	}
	if beforeSeq <= 0 && c.stream != nil {
		items = append(items, *c.stream)
	}
	return HistoryPage{Items: items, HasMore: hasMore}, nil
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

// AgentUsage reads the native agent's persisted usage for a session.
func (s *Sessions) AgentUsage(id string) (core.AgentUsage, error) {
	v, err := s.store.Session(id)
	if err != nil {
		return core.AgentUsage{}, err
	}
	if v.AgentID != core.AgentLuna {
		return core.AgentUsage{}, core.ErrNotFound
	}
	u, err := agent.ReadMeterState(s.store, id)
	if err != nil {
		return core.AgentUsage{}, err
	}
	return core.AgentUsage{InputTokens: u.InputTokens, OutputTokens: u.OutputTokens, CostMicros: u.CostMicros, CostKnown: u.CostKnown, Uncertain: u.Uncertain, Pending: u.Pending, TokenLimit: u.TokenLimit, MoneyLimitMicros: u.MoneyLimitMicros}, nil
}
