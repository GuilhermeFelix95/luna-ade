// Package native adapts Luna's agent engine to its conversation contract.
package native

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"luna/internal/agent"
	"luna/internal/core"
	"luna/internal/drivers"
)

type Registry interface {
	List() ([]agent.ProviderConfig, error)
	ResolveProfile(string) (agent.Provider, agent.ProviderConfig, error)
}
type Driver struct {
	Registry    Registry
	Store       agent.SessionStore
	PluginTools func(sessionID string) []agent.Tool
}

func (d Driver) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if d.Registry == nil {
		return nil, errors.New("agent: provider registry unavailable")
	}
	if cfg.Later != nil {
		select {
		case cfg.Dir = <-cfg.Later:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	w, err := agent.OpenWorkspace(cfg.Dir)
	if err != nil {
		return nil, err
	}
	meter, err := agent.NewMeter(d.Store, cfg.SessionID)
	if err != nil {
		_ = w.Close()
		return nil, err
	}
	history, resumed, err := loadHistory(d.Store, cfg.SessionID, cfg.ResumeID, cfg.AttachmentDir)
	if err != nil {
		_ = w.Close()
		return nil, err
	}
	runCtx, cancel := context.WithCancel(context.Background())
	remotes := []*remoteTools{}
	for _, cfgRemote := range []struct {
		address, prefix string
		approval        bool
	}{{cfg.Question, "", false}, {cfg.Browser, "browser_", true}} {
		if cfgRemote.address == "" {
			continue
		}
		remote, err := connectMCP(ctx, cfgRemote.address, cfgRemote.prefix, cfgRemote.approval)
		if err != nil {
			for _, r := range remotes {
				_ = r.session.Close()
			}
			cancel()
			_ = w.Close()
			return nil, err
		}
		remotes = append(remotes, remote)
	}
	return &conversation{history: history, savedCount: len(history), meter: meter, store: d.Store, sessionID: cfg.SessionID, resumed: resumed, remotes: remotes, pluginTools: d.PluginTools, registry: d.Registry, workspace: w, dir: cfg.Dir, events: make(chan drivers.Event, 64), ctx: runCtx, stop: cancel, allowAll: cfg.AllowAll, planning: cfg.Question != "", autoImplement: cfg.PlanAutoImplement, systemPrompt: cfg.SystemPrompt, pending: map[string]chan bool{}}, nil
}

type conversation struct {
	mu            sync.Mutex
	agy           agent.AntigravitySession // kept agy process, used by the antigravity-cli profile
	registry      Registry
	workspace     *agent.Workspace
	dir           string
	events        chan drivers.Event
	ctx           context.Context
	stop          context.CancelFunc
	turn          context.CancelFunc
	wg            sync.WaitGroup
	once          sync.Once
	model         string
	effort        string // empty: the API's default
	history       []agent.Message
	savedCount    int
	allowAll      bool
	planning      bool
	autoImplement bool
	systemPrompt  string
	pending       map[string]chan bool
	requestSeq    uint64
	turnSeq       uint64
	remotes       []*remoteTools
	pluginTools   func(sessionID string) []agent.Tool
	user          userServers // touched only by the running turn and by Stop after it
	store         agent.SessionStore
	sessionID     string
	resumed       bool
	meter         *agent.Meter
	steered       []steeredInput
}

type steeredInput struct {
	text  string
	files []drivers.File
}

// Steer injects a user message into the currently running turn without cancelling it.
// Returns false when no turn is active.
func (c *conversation) Steer(text string, files []drivers.File) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.ctx.Err() != nil || c.turn == nil {
		return false
	}
	c.steered = append(c.steered, steeredInput{text: text, files: append([]drivers.File(nil), files...)})
	return true
}

func (c *conversation) drainSteered(ctx context.Context) []agent.Message {
	c.mu.Lock()
	if len(c.steered) == 0 {
		c.mu.Unlock()
		return nil
	}
	pending := c.steered
	c.steered = nil
	c.mu.Unlock()
	out := make([]agent.Message, 0, len(pending))
	for _, s := range pending {
		imgs, attachedText, err := attachments(ctx, s.files)
		txt := s.text
		if err == nil {
			txt += attachedText
		}
		out = append(out, agent.Message{Role: "user", Text: txt, Images: imgs})
	}
	return out
}

func (c *conversation) Events() <-chan drivers.Event { return c.events }
func (c *conversation) emit(ev drivers.Event) {
	select {
	case c.events <- ev:
	case <-c.ctx.Done():
	}
}

// modelLister is a registry that can ask each API which models it offers.
type modelLister interface {
	Models(context.Context, string) ([]agent.ModelInfo, error)
}

// models lists a profile's models, plus its default one when the API does not.
func (c *conversation) models(ctx context.Context, p agent.ProviderConfig) []agent.ModelInfo {
	var models []agent.ModelInfo
	if lister, ok := c.registry.(modelLister); ok {
		models, _ = lister.Models(ctx, p.ID)
	}
	if p.Model != "" && !slices.ContainsFunc(models, func(m agent.ModelInfo) bool { return m.ID == p.Model }) {
		models = append([]agent.ModelInfo{{ID: p.Model}}, models...)
	}
	if len(models) == 0 && p.Kind == "claude-cli" {
		models = agent.ClaudeCLIModels(p.Model)
	}
	if len(models) == 0 && p.Kind == "antigravity-cli" {
		models = []agent.ModelInfo{{ID: "default", Efforts: agent.AntigravityCLIEfforts}}
	}
	return models
}

// info is what the API says about the chosen "profile:model".
func (c *conversation) info(ref string) agent.ModelInfo {
	id, model, _ := strings.Cut(ref, ":")
	all, err := c.registry.List()
	if err != nil {
		return agent.ModelInfo{}
	}
	ctx, cancel := context.WithTimeout(c.ctx, 10*time.Second)
	defer cancel()
	for _, p := range all {
		if p.ID != id {
			continue
		}
		for _, m := range c.models(ctx, p) {
			if m.ID == model {
				return m
			}
		}
	}
	return agent.ModelInfo{}
}

// defaultEffort leaves the choice to the API.
const defaultEffort = "default"

// Options offers every model of every profile as "profile:model", grouped by
// profile. A profile whose list fails still offers its default model.
func (c *conversation) Options() core.ModelOptions {
	options := core.ModelOptions{}
	all, err := c.registry.List()
	if err != nil {
		return options
	}
	all = slices.DeleteFunc(all, func(p agent.ProviderConfig) bool {
		return p.Credential == "missing" || (p.Credential == "none" && p.Kind != "compatible" && p.Kind != "claude-cli" && p.Kind != "antigravity-cli")
	})
	ctx, cancel := context.WithTimeout(c.ctx, 10*time.Second)
	defer cancel()
	perProfile := make([][]agent.ModelInfo, len(all))
	var wg sync.WaitGroup
	for i, p := range all {
		wg.Add(1)
		go func(idx int, prof agent.ProviderConfig) {
			defer wg.Done()
			perProfile[idx] = c.models(ctx, prof)
		}(i, p)
	}
	wg.Wait()
	efforts := map[string][]string{}
	first := ""
	for i, p := range all {
		for _, model := range perProfile[i] {
			id := p.ID + ":" + model.ID
			choice := core.Choice{ID: id, Name: model.ID}
			if len(all) > 1 {
				choice.Group = p.Name
			}
			options.Models = append(options.Models, choice)
			// Adapters that accept a reasoning effort level.
			if p.Kind == "compatible" || p.Kind == "openai" || p.Kind == "openai-codex" || p.Kind == "opencode-zen" || p.Kind == "opencode-go" || p.Kind == "claude-cli" || p.Kind == "antigravity-cli" {
				efforts[id] = model.Efforts
			}
			if first == "" && model.ID == p.Model {
				first = id
			}
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	options.Model = c.model
	if options.Model == "" {
		options.Model = first
	}
	if options.Model == "" && len(options.Models) > 0 {
		options.Model = options.Models[0].ID
	}
	if levels := efforts[options.Model]; len(levels) > 0 {
		options.Efforts = []core.Choice{{ID: defaultEffort, Name: "Padrão"}}
		for _, level := range levels {
			options.Efforts = append(options.Efforts, core.Choice{ID: level, Name: level})
		}
		options.Effort = defaultEffort
		if slices.Contains(levels, c.effort) {
			options.Effort = c.effort
		}
	}
	return options
}
func (c *conversation) SetOption(ctx context.Context, kind, value string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	options := c.Options()
	choices := options.Models
	if kind == core.KindEffort {
		choices = options.Efforts
	}
	if (kind != core.KindModel && kind != core.KindEffort) || !slices.ContainsFunc(choices, func(o core.Choice) bool { return o.ID == value }) {
		return core.ErrNotFound
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.turn != nil {
		return errors.New("agent: turn in progress")
	}
	if kind == core.KindModel {
		c.model = value
	} else {
		c.effort = value
	}
	return nil
}
func (c *conversation) Commands(context.Context) []core.Command { return lunaCommands }

// compactAt is the ceiling chosen for this session, 0 for none.
func (c *conversation) compactAt() int {
	if c.store == nil || c.sessionID == "" {
		return 0
	}
	saved, err := c.store.NativeState(c.sessionID, "compact")
	if err != nil {
		return 0
	}
	n, _ := strconv.Atoi(saved)
	return n
}

// setLimit answers @auto-compact-luna.
func (c *conversation) setLimit(value string) error {
	n, err := tokens(value)
	if err != nil {
		return err
	}
	if c.store == nil || c.sessionID == "" {
		return errors.New("agent: sessão sem armazenamento")
	}
	if err = c.store.SetNativeState(c.sessionID, "compact", strconv.Itoa(n)); err != nil {
		return err
	}
	text := "Nesta sessão, volta a valer o teto do provedor ou, sem ele, a janela do modelo."
	if n > 0 {
		text = fmt.Sprintf("Nesta sessão, a conversa será resumida ao passar de %d tokens (ou antes, no limite do modelo).", n)
	}
	c.emit(drivers.Text{Text: text})
	return nil
}
func (c *conversation) Ref() string {
	if c.sessionID == "" {
		return ""
	}
	return "native:" + c.sessionID
}
func (c *conversation) Resumed() bool   { return c.resumed }
func (c *conversation) CanResume() bool { return c.store != nil && c.sessionID != "" }
func (c *conversation) Prompt(text string, files []drivers.File, more ...string) {
	c.mu.Lock()
	if c.ctx.Err() != nil || c.turn != nil {
		c.mu.Unlock()
		return
	}
	ctx, cancel := context.WithCancel(c.ctx)
	c.turnSeq++
	turnID := c.turnSeq
	c.turn = cancel
	model := c.model
	effort := c.effort
	history := append([]agent.Message(nil), c.history...)
	if len(history) == 0 {
		sys := agent.DefaultSystemPrompt
		if c.systemPrompt != "" {
			sys += "\n\n" + c.systemPrompt
		}
		history = append(history, agent.Message{Role: "system", Text: sys})
	}
	c.wg.Add(1)
	c.mu.Unlock()
	go func() {
		defer c.wg.Done()
		finish := func(err error) {
			c.mu.Lock()
			c.turn = nil
			c.mu.Unlock()
			cancel()
			c.emit(drivers.TurnEnd{Err: err})
		}
		name, value, isCommand := command(text)
		follow := ""
		if isCommand {
			follow = rest(text)
		}
		if isCommand && name == limitCommand {
			if err := c.setLimit(value); err != nil || follow == "" {
				finish(err)
				return
			}
			isCommand, text = false, follow
			c.emit(drivers.Text{Text: "\n\n"})
		}
		images, attachedText, err := attachments(ctx, files)
		if err != nil {
			finish(err)
			return
		}
		text += attachedText
		if model == "" {
			options := c.Options()
			model = options.Model
			if model != "" {
				c.mu.Lock()
				if c.model == "" {
					c.model = model
				}
				c.mu.Unlock()
			}
		}
		provider, selected, err := c.registry.ResolveProfile(model)
		if err != nil {
			finish(err)
			return
		}
		for _, extra := range more {
			if extra != "" {
				text += "\n\n" + extra
			}
		}
		tools := append(c.workspace.Tools(), agent.CommandTool(c.dir))
		for _, remote := range c.remotes {
			tools = append(tools, remote.tools...)
		}
		userTools, err := c.user.tools(ctx, c.dir, selected.MCPServers)
		if err != nil {
			finish(err)
			return
		}
		tools = append(tools, userTools...)
		if c.pluginTools != nil {
			tools = append(tools, c.pluginTools(c.sessionID)...)
		}
		maxAgents := selected.MaxSubagents
		if maxAgents < 1 {
			maxAgents = 4
		}
		price := agent.Price{Known: selected.PriceKnown, InputMicros: selected.InputPriceMicros, OutputMicros: selected.OutputPriceMicros}
		report := func(state agent.MeterState) {
			c.emit(drivers.Billing{Usage: core.AgentUsage{InputTokens: state.InputTokens, OutputTokens: state.OutputTokens, CostMicros: state.CostMicros, CostKnown: state.CostKnown, Uncertain: state.Uncertain, Pending: state.Pending, TokenLimit: selected.TokenLimit, MoneyLimitMicros: selected.MoneyLimitMicros}})
		}
		report(c.meter.Snapshot())
		info := c.info(model)
		if tuner, ok := provider.(interface{ Tune(string, int, int) }); ok {
			if !slices.Contains(info.Efforts, effort) {
				effort = ""
			}
			tuner.Tune(effort, info.MaxOutput, info.ContextWindow)
		}
		if scoped, ok := provider.(interface{ SetSession(string) }); ok {
			scoped.SetSession(c.sessionID)
		}
		if ctxAware, ok := provider.(interface{ SetSessionContext(string, bool) }); ok {
			ctxAware.SetSessionContext(c.dir, c.allowAll)
		}
		if kept, ok := provider.(interface {
			UseProcess(*agent.AntigravitySession)
		}); ok {
			kept.UseProcess(&c.agy)
		}
		if hooked, ok := provider.(interface {
			SetConversationHooks(string, func(string), func(string, string, string, string, string))
		}); ok {
			savedConv := ""
			if c.store != nil && c.sessionID != "" {
				savedConv, _ = c.store.NativeState(c.sessionID, "agy_conv")
			}
			hooked.SetConversationHooks(savedConv, func(id string) {
				if c.store != nil && c.sessionID != "" && id != "" {
					_ = c.store.SetNativeState(c.sessionID, "agy_conv", id)
				}
			}, func(id, title, status, input, output string) {
				c.emit(drivers.ToolCall{
					ID:     fmt.Sprintf("turn-%d-%s", turnID, id),
					Title:  title,
					Status: status,
					Input:  input,
					Output: output,
				})
			})
		}
		// Build an isolated provider (without shared --conversation/OnStep) for
		// compaction and subagents when the underlying provider supports it.
		var standaloneProvider agent.Provider = provider
		if iso, ok := provider.(interface{ Standalone() agent.Provider }); ok {
			standaloneProvider = iso.Standalone()
		}
		provider = agent.OriginProvider{Provider: provider, Source: model}
		provider = &agent.MeteredProvider{Provider: provider, Meter: c.meter, TokenLimit: selected.TokenLimit, MoneyLimit: selected.MoneyLimitMicros, Price: price, OnUpdate: report}
		standaloneProvider = agent.OriginProvider{Provider: standaloneProvider, Source: model}
		standaloneProvider = &agent.MeteredProvider{Provider: standaloneProvider, Meter: c.meter, TokenLimit: selected.TokenLimit, MoneyLimit: selected.MoneyLimitMicros, Price: price, OnUpdate: report}
		hasAskTool := false
		baseTools := make([]agent.Tool, 0, len(tools))
		for _, tool := range tools {
			if tool.Name == "ask_question" {
				hasAskTool = true
				continue
			}
			baseTools = append(baseTools, tool)
		}
		gate := newPlanningGate(c.planning, c.autoImplement, hasAskTool, history, text)
		// Only the main agent: a subagent's list would replace it. Luna's MCP
		// server offers the same tool to the other agents.
		tools = append(slices.DeleteFunc(tools, func(t agent.Tool) bool { return t.Name == "update_plan" }), stepsTool(c.emit))
		ceiling := c.compactAt()
		if ceiling == 0 {
			ceiling = selected.CompactAt
		}
		if ceiling > 0 { // values saved before the minimum grew
			ceiling = max(ceiling, agent.MinCompactAt)
		}
		limit := agent.CompactLimit(info, ceiling)
		size := limit // the meter shows the model's window unless the user set less
		if ceiling == 0 {
			size = cmp.Or(info.ContextWindow, agent.UnknownWindow)
		}
		meterContext := func(used int) {
			c.emit(drivers.Context{Usage: core.ContextUsage{Used: int64(used), Size: int64(size)}})
		}
		compactor := agent.Compactor{Provider: standaloneProvider, Limit: limit, OnCompact: func(before, after int) {
			if c.store != nil && c.sessionID != "" {
				_ = c.store.SetNativeState(c.sessionID, "agy_conv", "")
			}
			c.emit(drivers.Text{Text: fmt.Sprintf("\n\n> Conversa resumida para liberar contexto: cerca de %d → %d tokens.\n\n", before, after)})
			meterContext(after)
		}}
		childCompactor := compactor
		childCompactor.OnCompact = func(before, after int) { // the meter is the main conversation's
			c.emit(drivers.Text{Text: fmt.Sprintf("\n\n> Subagente resumiu a própria conversa: cerca de %d → %d tokens.\n\n", before, after)})
		}
		var guardFn func(agent.Call, agent.Tool) (bool, string)
		if c.planning {
			guardFn = gate.allow
		}
		tools = append(tools, agent.DelegateTool(standaloneProvider, baseTools, c, maxAgents, guardFn, &childCompactor, func(run uint64, index int, m agent.Message) {
			if m.Text != "" {
				c.emit(drivers.ToolCall{ID: fmt.Sprintf("turn-%d-subagent-%d-%d", turnID, run, index), Title: fmt.Sprintf("Subagente %d", index+1), Status: "running", Output: m.Text})
			}
		}, func(run uint64, index int, call agent.Call, status, result string) {
			c.emit(drivers.ToolCall{ID: fmt.Sprintf("turn-%d-subagent-%d-%d-%s", turnID, run, index, call.ID), Title: fmt.Sprintf("Subagente %d · %s", index+1, call.Name), Status: status, Input: string(call.Arguments), Output: result})
		}, func(run uint64, index int, status string) {
			c.emit(drivers.ToolCall{ID: fmt.Sprintf("turn-%d-subagent-%d-%d", turnID, run, index), Title: fmt.Sprintf("Subagente %d", index+1), Status: status})
		}))
		if isCommand { // only @compactar is left
			compacted, err := compactor.Compact(ctx, history, true)
			if err == nil && agent.ContextTokens(compacted) >= agent.ContextTokens(history) {
				c.emit(drivers.Text{Text: "Ainda não há o que resumir."})
			}
			if err == nil {
				c.mu.Lock()
				c.history = compacted
				c.savedCount = 0
				c.mu.Unlock()
				var n int
				n, err = saveHistoryIncremental(c.store, c.sessionID, compacted, 0)
				if err == nil {
					c.mu.Lock()
					c.savedCount = n
					c.mu.Unlock()
				}
			}
			if err != nil || follow == "" {
				finish(err)
				return
			}
			history, text = compacted, follow
		}
		engine := agent.Engine{Compactor: &compactor, Provider: provider, InputImages: images, Tools: tools, DrainSteer: func() []agent.Message {
			return c.drainSteered(ctx)
		}, SaveCheckpoint: func(messages []agent.Message) error {
			c.mu.Lock()
			prev := c.savedCount
			c.mu.Unlock()
			n, saveErr := saveHistoryIncremental(c.store, c.sessionID, messages, prev)
			if saveErr == nil {
				c.mu.Lock()
				c.savedCount = n
				c.mu.Unlock()
			}
			return saveErr
		}, Approver: c, MaxSteps: 100, Guard: guardFn, AfterResponse: func(m agent.Message) bool {
			stop := gate.after(m)
			if stop {
				c.emit(drivers.Text{Text: "\n\nPara autorizar a implementação, responda: pode implementar."})
			}
			return stop
		}, OnDelta: func(delta string) { c.emit(drivers.Text{Text: delta}) }, OnMessage: func(m agent.Message) {
			if u := m.Usage; u != nil {
				meterContext(int(u.InputTokens + u.OutputTokens))
			}
			if m.Text != "" {
				c.emit(drivers.Text{Text: m.Text})
			}
		}, OnTool: func(call agent.Call, status, result string) {
			c.emit(drivers.ToolCall{ID: fmt.Sprintf("turn-%d-%s", turnID, call.ID), Title: call.Name, Status: status, Input: string(call.Arguments), Output: result})
		}}
		result, err := engine.Run(ctx, history, text)
		repaired := repairHistory(result)
		c.mu.Lock()
		c.history = repaired
		prev := c.savedCount
		c.mu.Unlock()
		if err != nil {
			if n, saveErr := saveHistoryIncremental(c.store, c.sessionID, repaired, prev); saveErr == nil {
				c.mu.Lock()
				c.savedCount = n
				c.mu.Unlock()
			}
		}
		finish(err)
	}()
}
func (c *conversation) Approve(ctx context.Context, call agent.Call) (bool, error) {
	if c.allowAll {
		return true, nil
	}
	c.mu.Lock()
	c.requestSeq++
	id := fmt.Sprintf("luna-approval-%d", c.requestSeq)
	response := make(chan bool, 1)
	c.pending[id] = response
	c.mu.Unlock()
	defer func() { c.mu.Lock(); delete(c.pending, id); c.mu.Unlock() }()
	c.emit(drivers.Permission{RequestID: id, Title: call.Name, Detail: string(call.Arguments), Options: []core.Option{{ID: "allow", Name: "Permitir uma vez", Kind: "allow_once"}, {ID: "deny", Name: "Negar", Kind: "reject_once"}}})
	select {
	case allowed := <-response:
		return allowed, nil
	case <-ctx.Done():
		return false, ctx.Err()
	}
}
func (c *conversation) Respond(id, option string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	ch := c.pending[id]
	if ch == nil {
		return core.ErrNotFound
	}
	if option != "allow" && option != "deny" {
		return core.ErrNotFound
	}
	select {
	case ch <- option == "allow":
		return nil
	default:
		return errors.New("agent: approval already answered")
	}
}
func (c *conversation) Cancel() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.turn != nil {
		c.turn()
	}
	return nil
}
func (c *conversation) Stop() error {
	c.once.Do(func() {
		c.mu.Lock()
		c.stop()
		c.mu.Unlock()
		c.wg.Wait()
		for _, remote := range c.remotes {
			_ = remote.session.Close()
		}
		c.user.close()
		c.agy.Close()
		_ = c.workspace.Close()
		close(c.events)
	})
	return nil
}
