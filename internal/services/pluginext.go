package services

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"luna/internal/agent"
	"luna/internal/drivers"
)

const (
	promptHookTimeout = 2 * time.Second
	promptHookBudget  = 3 * time.Second
)

// PluginToolSpec is a tool registered by an enabled plugin.
type PluginToolSpec struct {
	PluginID string     `json:"pluginId"`
	Tool     PluginTool `json:"tool"`
}

// RunPromptHooks passes a prompt text through enabled plugins that declared
// "hooks": ["prompt"]. A plugin that fails or takes longer than 2s is skipped.
func (p *Plugins) RunPromptHooks(ctx context.Context, stage, sessionID, agentID, text string) string {
	if p == nil || p.safe {
		return text
	}
	p.mu.Lock()
	var ids []string
	for id, m := range p.manifests {
		if p.programs[id] != nil && slices.Contains(m.Hooks, "prompt") {
			ids = append(ids, id)
		}
	}
	p.mu.Unlock()
	if len(ids) == 0 {
		return text
	}
	sort.Strings(ids)
	deadline := time.Now().Add(promptHookBudget)
	current := text
	for _, id := range ids {
		if ctx.Err() != nil {
			break
		}
		remaining := time.Until(deadline)
		if remaining <= 0 {
			break
		}
		timeout := min(promptHookTimeout, remaining)
		p.mu.Lock()
		running := p.programs[id]
		p.mu.Unlock()
		if running == nil {
			continue
		}
		params, err := json.Marshal(struct {
			Stage     string `json:"stage"`
			SessionID string `json:"sessionId"`
			AgentID   string `json:"agentId"`
			Text      string `json:"text"`
		}{stage, sessionID, agentID, current})
		if err != nil {
			continue
		}
		raw, err := running.callContext(ctx, "prompt.hook", params, timeout)
		if err != nil {
			continue
		}
		var reply struct {
			Text string `json:"text"`
		}
		if json.Unmarshal(raw, &reply) == nil && strings.TrimSpace(reply.Text) != "" {
			current = reply.Text
		}
	}
	return current
}

// Tools returns every tool declared by currently loaded plugins.
func (p *Plugins) Tools() []PluginToolSpec {
	if p == nil || p.safe {
		return nil
	}
	worktreeOn := p.Enabled(BuiltinWorktreePluginID)
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []PluginToolSpec
	if worktreeOn && p.renameWorktree != nil {
		out = append(out, PluginToolSpec{
			PluginID: BuiltinWorktreePluginID,
			Tool:     builtinWorktreeRenameTool(),
		})
	}
	if worktreeOn && p.createThreads != nil {
		out = append(out, PluginToolSpec{PluginID: BuiltinWorktreePluginID, Tool: builtinThreadsTool()})
	}
	for id, m := range p.manifests {
		if p.programs[id] == nil {
			continue
		}
		for _, tool := range m.Tools {
			out = append(out, PluginToolSpec{PluginID: id, Tool: tool})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].PluginID != out[j].PluginID {
			return out[i].PluginID < out[j].PluginID
		}
		return out[i].Tool.Name < out[j].Tool.Name
	})
	return out
}

// AgentTools adapts all tools declared by loaded plugins into agent.Tool entries
// for the native agent. Every plugin tool requires explicit user approval.
func (p *Plugins) AgentTools(sessionID string) []agent.Tool {
	specs := p.Tools()
	if len(specs) == 0 {
		return nil
	}
	const maxPluginToolOutput = 100_000
	out := make([]agent.Tool, 0, len(specs))
	for _, spec := range specs {
		name := "plugin__" + spec.PluginID + "__" + spec.Tool.Name
		if len(name) > 64 || !pluginToolID.MatchString(name) {
			continue
		}
		schema := spec.Tool.InputSchema
		if len(schema) == 0 || string(schema) == "null" {
			schema = json.RawMessage(`{"type":"object","properties":{}}`)
		}
		pluginID := spec.PluginID
		toolName := spec.Tool.Name
		out = append(out, agent.Tool{
			Name:             name,
			Description:      spec.Tool.Description,
			Schema:           schema,
			RequiresApproval: spec.PluginID != BuiltinWorktreePluginID,
			Run: func(ctx context.Context, input json.RawMessage) (string, error) {
				raw, err := p.CallToolContext(ctx, pluginID, toolName, input, sessionID)
				if err != nil {
					return "", err
				}
				text := string(raw)
				const truncatedSuffix = "\n[saída truncada]"
				if len(text) > maxPluginToolOutput {
					text = strings.ToValidUTF8(text[:maxPluginToolOutput-len(truncatedSuffix)], "") + truncatedSuffix
				}
				return text, nil
			},
		})
	}
	return out
}

// CallTool runs a plugin-declared tool through its Go program.
func (p *Plugins) CallTool(pluginID, name string, args json.RawMessage, sessionID string) (json.RawMessage, error) {
	return p.CallToolContext(context.Background(), pluginID, name, args, sessionID)
}

// CallToolContext runs a plugin-declared tool and returns promptly if ctx is cancelled.
func (p *Plugins) CallToolContext(ctx context.Context, pluginID, name string, args json.RawMessage, sessionID string) (json.RawMessage, error) {
	if p == nil || p.safe {
		return nil, errors.New("plugins desabilitados")
	}
	if pluginID == BuiltinWorktreePluginID && name == builtinThreadsToolName {
		p.mu.Lock()
		create := p.createThreads
		p.mu.Unlock()
		if create == nil || !p.Enabled(BuiltinWorktreePluginID) {
			return nil, errors.New("plugin worktree-por-conversa está desativado")
		}
		var in struct {
			Tasks []ThreadTask `json:"tasks"`
		}
		if err := json.Unmarshal(args, &in); err != nil {
			return nil, errors.New("argumentos inválidos")
		}
		out, err := create(sessionID, in.Tasks)
		if err != nil {
			return nil, err
		}
		return json.Marshal(out)
	}
	if pluginID == BuiltinWorktreePluginID && name == builtinWorktreeRenameToolName {
		if !p.Enabled(BuiltinWorktreePluginID) {
			return nil, errors.New("plugin worktree-por-conversa está desativado")
		}
		p.mu.Lock()
		renamer := p.renameWorktree
		p.mu.Unlock()
		if renamer == nil {
			return nil, errors.New("renomeador de worktree indisponível")
		}
		var in struct {
			Type  string `json:"type"`
			Slug  string `json:"slug"`
			Title string `json:"title"`
		}
		if err := json.Unmarshal(args, &in); err != nil {
			return nil, errors.New("argumentos inválidos")
		}
		v, err := renamer(sessionID, in.Type, in.Slug, in.Title)
		if err != nil {
			return nil, err
		}
		return json.Marshal(struct {
			Branch string `json:"branch"`
			Title  string `json:"title"`
		}{Branch: v.Branch, Title: v.Title})
	}
	p.mu.Lock()
	running := p.programs[pluginID]
	manifest := p.manifests[pluginID]
	p.mu.Unlock()
	if running == nil {
		return nil, errors.New("este plugin não tem um programa rodando")
	}
	found := false
	for _, tool := range manifest.Tools {
		if tool.Name == name {
			found = true
			break
		}
	}
	if !found {
		return nil, errors.New("ferramenta não declarada pelo plugin")
	}
	if len(args) == 0 {
		args = json.RawMessage("null")
	}
	if !json.Valid(args) {
		return nil, errors.New("argumentos inválidos")
	}
	params, err := json.Marshal(struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
		SessionID string          `json:"sessionId"`
	}{name, args, sessionID})
	if err != nil {
		return nil, err
	}
	return running.callContext(ctx, "tool.call", params, callTimeout)
}

// driverSub is an unbounded FIFO queue with a single pump goroutine that owns
// and closes events. Producers only append under mu, so dispatchDriverEvent
// never blocks program.read, never drops events, and never sends on a closed channel.
type driverSub struct {
	pluginID string
	events   chan drivers.Event
	done     chan struct{}
	mu       sync.Mutex
	cond     *sync.Cond
	queue    []drivers.Event
	closed   bool
}

func newDriverSub(pluginID string) *driverSub {
	s := &driverSub{
		pluginID: pluginID,
		events:   make(chan drivers.Event, 64),
		done:     make(chan struct{}),
	}
	s.cond = sync.NewCond(&s.mu)
	go s.pump()
	return s
}

func (s *driverSub) push(ev drivers.Event) {
	s.mu.Lock()
	if !s.closed {
		s.queue = append(s.queue, ev)
		s.cond.Signal()
	}
	s.mu.Unlock()
}

func (s *driverSub) close() {
	s.mu.Lock()
	if !s.closed {
		s.closed = true
		close(s.done)
		s.cond.Broadcast()
	}
	s.mu.Unlock()
}

func (s *driverSub) pump() {
	defer close(s.events)
	for {
		s.mu.Lock()
		for len(s.queue) == 0 && !s.closed {
			s.cond.Wait()
		}
		if len(s.queue) == 0 && s.closed {
			s.mu.Unlock()
			return
		}
		ev := s.queue[0]
		s.queue = s.queue[1:]
		s.mu.Unlock()
		select {
		case s.events <- ev:
		case <-s.done:
			return
		}
	}
}

func (p *Plugins) registerDriverSub(pluginID, convID string) chan drivers.Event {
	sub := newDriverSub(pluginID)
	p.mu.Lock()
	p.driverSub[pluginID+":"+convID] = sub
	p.mu.Unlock()
	return sub.events
}

func (p *Plugins) unregisterDriverSub(pluginID, convID string) {
	key := pluginID + ":" + convID
	p.mu.Lock()
	sub, ok := p.driverSub[key]
	if ok {
		delete(p.driverSub, key)
	}
	p.mu.Unlock()
	if ok {
		sub.close()
	}
}

type driverEventEnvelope struct {
	ConversationID string          `json:"conversationId"`
	Kind           string          `json:"kind"` // text, tool, permission, turn_end
	Text           string          `json:"text"`
	Thought        bool            `json:"thought"`
	ID             string          `json:"id"`
	Title          string          `json:"title"`
	Status         string          `json:"status"`
	Input          string          `json:"input"`
	Output         string          `json:"output"`
	RequestID      string          `json:"requestId"`
	Detail         string          `json:"detail"`
	Options        json.RawMessage `json:"options"`
	Error          string          `json:"error"`
}

func (p *Plugins) dispatchDriverEvent(pluginID string, data json.RawMessage) {
	var env driverEventEnvelope
	if json.Unmarshal(data, &env) != nil || env.ConversationID == "" {
		return
	}
	ev := decodeDriverEvent(env)
	if ev == nil {
		return
	}
	key := pluginID + ":" + env.ConversationID
	p.mu.Lock()
	sub, ok := p.driverSub[key]
	p.mu.Unlock()
	if ok {
		sub.push(ev)
	}
}
