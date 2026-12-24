package acp

import (
	"context"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/core"
)

// categories of the agent's config options, by the kind of choice.
var categories = map[string]sdk.SessionConfigOptionCategory{
	core.KindModel:  sdk.SessionConfigOptionCategoryModel,
	core.KindEffort: sdk.SessionConfigOptionCategoryThoughtLevel,
}

func (c *conversation) setConfig(options []sdk.SessionConfigOption) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.config = options
}

// option returns the selector of a kind, if the agent has one.
func (c *conversation) option(kind string) (*sdk.SessionConfigOptionSelect, []core.Choice) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, o := range c.config {
		s := o.Select
		if s == nil || s.Category == nil || *s.Category != categories[kind] {
			continue
		}
		var values []sdk.SessionConfigSelectOption
		if s.Options.Ungrouped != nil {
			values = *s.Options.Ungrouped
		}
		if s.Options.Grouped != nil {
			for _, g := range *s.Options.Grouped {
				values = append(values, g.Options...)
			}
		}
		choices := make([]core.Choice, len(values))
		for i, v := range values {
			choices[i] = core.Choice{ID: string(v.Value), Name: v.Name}
		}
		return s, choices
	}
	return nil, nil
}

// Options implements drivers.Conversation.
func (c *conversation) Options() core.ModelOptions {
	var out core.ModelOptions
	if s, choices := c.option(core.KindModel); s != nil {
		out.Model, out.Models = string(s.CurrentValue), choices
	}
	if s, choices := c.option(core.KindEffort); s != nil {
		out.Effort, out.Efforts = string(s.CurrentValue), choices
	}
	return out
}

// SetOption implements drivers.Conversation.
func (c *conversation) SetOption(ctx context.Context, kind, value string) error {
	s, choices := c.option(kind)
	if s == nil || !offered(choices, value) {
		return core.ErrNotFound
	}
	if string(s.CurrentValue) == value {
		return nil
	}
	res, err := c.conn.SetSessionConfigOption(ctx, sdk.SetSessionConfigOptionRequest{
		ValueId: &sdk.SetSessionConfigOptionValueId{
			SessionId: c.id, ConfigId: s.Id, Value: sdk.SessionConfigValueId(value),
		},
	})
	if err != nil {
		return err
	}
	c.setConfig(res.ConfigOptions)
	// Another model may bring another permission mode: put the user's back.
	if kind == core.KindModel && c.mode != "" {
		if _, err := c.conn.SetSessionMode(ctx, sdk.SetSessionModeRequest{SessionId: c.id, ModeId: c.mode}); err != nil {
			_ = c.Stop()
			return err
		}
	}
	return nil
}

func offered(choices []core.Choice, value string) bool {
	for _, c := range choices {
		if c.ID == value {
			return true
		}
	}
	return false
}
