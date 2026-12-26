package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

var nextPluginConvID atomic.Uint64

// ChatDriver returns a drivers.Converser backed by an enabled plugin declaring driverID.
func (p *Plugins) ChatDriver(driverID string) drivers.Converser {
	if p == nil || p.safe {
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	for id, m := range p.manifests {
		if p.programs[id] == nil {
			continue
		}
		for _, d := range m.Drivers {
			if d.ID == driverID {
				return &PluginConverser{plugins: p, pluginID: id, driverID: d.ID}
			}
		}
	}
	return nil
}

// Drivers returns all conversation drivers exposed by loaded plugins.
func (p *Plugins) Drivers() map[string]drivers.Converser {
	if p == nil || p.safe {
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	out := map[string]drivers.Converser{}
	for id, m := range p.manifests {
		if p.programs[id] == nil {
			continue
		}
		for _, d := range m.Drivers {
			out[d.ID] = &PluginConverser{plugins: p, pluginID: id, driverID: d.ID}
		}
	}
	return out
}

// PluginConverser adapts a plugin's Go NDJSON subprocess to drivers.Converser.
type PluginConverser struct {
	plugins  *Plugins
	pluginID string
	driverID string
}

// Open starts a conversation inside the plugin's Go program.
func (c *PluginConverser) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	c.plugins.mu.Lock()
	running := c.plugins.programs[c.pluginID]
	c.plugins.mu.Unlock()
	if running == nil {
		return nil, errors.New("o programa do plugin não está rodando")
	}
	convID := fmt.Sprintf("conv-%d", nextPluginConvID.Add(1))
	events := c.plugins.registerDriverSub(c.pluginID, convID)
	params, err := json.Marshal(struct {
		DriverID          string `json:"driverId"`
		ConversationID    string `json:"conversationId"`
		SessionID         string `json:"sessionId"`
		AttachmentDir     string `json:"attachmentDir,omitempty"`
		PlanAutoImplement bool   `json:"planAutoImplement,omitempty"`
		Dir               string `json:"dir"`
		ResumeID          string `json:"resumeId"`
		AllowAll          bool   `json:"allowAll"`
		Browser           string `json:"browser,omitempty"`
		Question          string `json:"question,omitempty"`
		SystemPrompt      string `json:"systemPrompt"`
	}{
		c.driverID, convID, cfg.SessionID, cfg.AttachmentDir, cfg.PlanAutoImplement,
		cfg.Dir, cfg.ResumeID, cfg.AllowAll, cfg.Browser, cfg.Question, cfg.SystemPrompt,
	})
	if err != nil {
		c.plugins.unregisterDriverSub(c.pluginID, convID)
		return nil, err
	}
	raw, err := running.callContext(ctx, "driver.open", params, callTimeout)
	if err != nil {
		c.plugins.unregisterDriverSub(c.pluginID, convID)
		return nil, err
	}
	var opened struct {
		Ref       string `json:"ref"`
		CanResume bool   `json:"canResume"`
	}
	if len(raw) > 0 && string(raw) != "null" {
		if err := json.Unmarshal(raw, &opened); err != nil {
			c.plugins.unregisterDriverSub(c.pluginID, convID)
			return nil, fmt.Errorf("resposta inválida de driver.open: %w", err)
		}
	}
	return &pluginConversation{
		plugins:   c.plugins,
		running:   running,
		pluginID:  c.pluginID,
		driverID:  c.driverID,
		convID:    convID,
		ref:       opened.Ref,
		canResume: opened.CanResume,
		resumed:   cfg.ResumeID != "",
		events:    events,
	}, nil
}

type pluginConversation struct {
	plugins   *Plugins
	running   *program // exact subprocess that owns this conversation
	pluginID  string
	driverID  string
	convID    string
	ref       string
	canResume bool
	resumed   bool
	events    chan drivers.Event
	stopOnce  sync.Once
}

func (c *pluginConversation) Events() <-chan drivers.Event { return c.events }

func (c *pluginConversation) Prompt(text string, files []drivers.File, more ...string) {
	if c.running == nil {
		return
	}
	params, err := json.Marshal(struct {
		DriverID       string         `json:"driverId"`
		ConversationID string         `json:"conversationId"`
		Text           string         `json:"text"`
		Files          []drivers.File `json:"files,omitempty"`
		More           []string       `json:"more,omitempty"`
	}{c.driverID, c.convID, text, files, more})
	if err != nil {
		return
	}
	// Fire-and-forget: long turns must not fail on callTimeout; the turn ends
	// when the plugin emits driver.event with kind "turn_end".
	if err := c.running.notify("driver.prompt", params); err != nil {
		c.plugins.dispatchDriverEvent(c.pluginID, mustJSON(driverEventEnvelope{
			ConversationID: c.convID,
			Kind:           "turn_end",
			Error:          err.Error(),
		}))
	}
}

func (c *pluginConversation) Cancel() error {
	return c.callSimple("driver.cancel", nil)
}

func (c *pluginConversation) Respond(requestID, optionID string) error {
	return c.callSimple("driver.respond", map[string]string{
		"requestId": requestID,
		"optionId":  optionID,
	})
}

const driverMetaTimeout = 5 * time.Second

func (c *pluginConversation) Options() core.ModelOptions {
	if c.running == nil {
		return core.ModelOptions{}
	}
	params, err := json.Marshal(map[string]string{
		"driverId":       c.driverID,
		"conversationId": c.convID,
	})
	if err != nil {
		return core.ModelOptions{}
	}
	raw, err := c.running.call("driver.options", params, driverMetaTimeout)
	if err != nil || len(raw) == 0 || string(raw) == "null" {
		return core.ModelOptions{}
	}
	var opts core.ModelOptions
	if err := json.Unmarshal(raw, &opts); err != nil {
		return core.ModelOptions{}
	}
	return opts
}

func (c *pluginConversation) Commands(ctx context.Context) []core.Command {
	if c.running == nil {
		return nil
	}
	params, err := json.Marshal(map[string]string{
		"driverId":       c.driverID,
		"conversationId": c.convID,
	})
	if err != nil {
		return nil
	}
	raw, err := c.running.callContext(ctx, "driver.commands", params, driverMetaTimeout)
	if err != nil || len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	var cmds []core.Command
	if err := json.Unmarshal(raw, &cmds); err != nil {
		return nil
	}
	return cmds
}

func (c *pluginConversation) SetOption(ctx context.Context, name, value string) error {
	if c.running == nil {
		return core.ErrNotFound
	}
	params, err := json.Marshal(map[string]string{
		"driverId":       c.driverID,
		"conversationId": c.convID,
		"name":           name,
		"value":          value,
	})
	if err != nil {
		return err
	}
	_, err = c.running.callContext(ctx, "driver.set_option", params, driverMetaTimeout)
	return err
}

func (c *pluginConversation) Stop() error {
	var err error
	c.stopOnce.Do(func() {
		err = c.callSimple("driver.stop", nil)
		c.plugins.unregisterDriverSub(c.pluginID, c.convID)
	})
	return err
}

func (c *pluginConversation) Ref() string     { return c.ref }
func (c *pluginConversation) Resumed() bool   { return c.resumed }
func (c *pluginConversation) CanResume() bool { return c.canResume }

func (c *pluginConversation) callSimple(method string, extra map[string]string) error {
	if c.running == nil {
		return nil
	}
	payload := map[string]string{
		"driverId":       c.driverID,
		"conversationId": c.convID,
	}
	for k, v := range extra {
		payload[k] = v
	}
	params, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = c.running.call(method, params, callTimeout)
	return err
}

func decodeDriverEvent(env driverEventEnvelope) drivers.Event {
	switch env.Kind {
	case "text":
		return drivers.Text{Text: env.Text, Thought: env.Thought, ID: env.ID}
	case "tool":
		return drivers.ToolCall{
			ID:     env.ID,
			Title:  env.Title,
			Status: env.Status,
			Input:  env.Input,
			Output: env.Output,
		}
	case "permission":
		var opts []core.Option
		_ = json.Unmarshal(env.Options, &opts)
		return drivers.Permission{
			RequestID: env.RequestID,
			Title:     env.Title,
			Detail:    env.Detail,
			Options:   opts,
		}
	case "turn_end":
		var err error
		if env.Error != "" {
			err = errors.New(env.Error)
		}
		return drivers.TurnEnd{Err: err}
	default:
		return nil
	}
}

func mustJSON(v any) json.RawMessage {
	data, _ := json.Marshal(v)
	return data
}

func (s *Sessions) chatDriver(agentID string) drivers.Converser {
	if d := s.agents.Chats[agentID]; d != nil {
		return d
	}
	if s.Plugins != nil {
		return s.Plugins.ChatDriver(agentID)
	}
	return nil
}

func (s *Sessions) isChatAgent(agentID string) bool {
	return core.IsConversation(agentID) || (s.Plugins != nil && s.Plugins.ChatDriver(agentID) != nil)
}

// PluginDriverInfo describes a loaded plugin's conversation driver for the UI.
type PluginDriverInfo struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	PluginID   string `json:"pluginId"`
	PluginName string `json:"pluginName"`
	Mode       string `json:"mode"`
}

// DriverInfos returns all conversation drivers declared by loaded plugins.
func (p *Plugins) DriverInfos() []PluginDriverInfo {
	if p == nil || p.safe {
		return []PluginDriverInfo{}
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	out := []PluginDriverInfo{}
	for id, m := range p.manifests {
		if p.programs[id] == nil {
			continue
		}
		for _, d := range m.Drivers {
			name := d.Name
			if name == "" {
				name = d.ID
			}
			mode := d.Mode
			if mode == "" {
				mode = "acp"
			}
			out = append(out, PluginDriverInfo{
				ID:         d.ID,
				Name:       name,
				PluginID:   id,
				PluginName: m.Name,
				Mode:       mode,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].PluginID != out[j].PluginID {
			return out[i].PluginID < out[j].PluginID
		}
		return out[i].ID < out[j].ID
	})
	return out
}
