// Package eval runs one turn of Luna's agent engine without the desktop app,
// for evaluation harnesses such as Harbor. It is not part of the product: the
// binary built from cmd/luna-agent is the only caller.
package eval

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"luna/internal/agent"
)

// DefaultSystemPrompt is the prompt the native driver uses for a new conversation.
const DefaultSystemPrompt = "Você é o agente da Luna. Trabalhe no projeto usando as ferramentas disponíveis, verifique suas alterações e siga as instruções do usuário. Peça aprovação para alterações e comandos quando solicitado. A pasta da sessão é o diretório de trabalho; comandos não são isolados. Responda em português quando o usuário escrever em português."

const (
	// DefaultMaxSteps and DefaultCommandTimeout mirror the native driver.
	DefaultMaxSteps       = 100
	DefaultCommandTimeout = 5 * time.Minute
	DefaultMaxSubagents   = 4
)

// Config describes one evaluation turn. Zero values take the defaults above.
type Config struct {
	Kind              string // openai, anthropic, google or compatible
	BaseURL           string
	Model             string
	Key               string
	Dir               string
	Prompt            string
	Effort            string
	MaxSteps          int
	CommandTimeout    time.Duration
	Delegate          bool
	MaxSubagents      int
	AllowInsecureHTTP bool
	ContextWindow     int // overrides what the API reports, when positive
	MaxOutput         int
	SystemPrompt      string
	Log               func(string) // progress lines; nil discards them
}

// Result is what the evaluation harness needs to know about a turn.
type Result struct {
	Final        string `json:"final"`
	Steps        int    `json:"steps"`
	ToolCalls    int    `json:"toolCalls"`
	InputTokens  int64  `json:"inputTokens"`
	OutputTokens int64  `json:"outputTokens"`
	CostMicros   int64  `json:"costMicros"`
	CostKnown    bool   `json:"costKnown"`
	Model        string `json:"model"`
	Error        string `json:"error,omitempty"`
}

// Run executes the prompt in cfg.Dir with the same tools, compaction and
// policy as the native driver. There is no one to ask: every tool call is
// approved, and the planning gate is not used.
func Run(ctx context.Context, cfg Config) (Result, error) {
	if strings.TrimSpace(cfg.Dir) == "" {
		return Result{}, errors.New("eval: directory required")
	}
	if strings.TrimSpace(cfg.Prompt) == "" {
		return Result{}, errors.New("eval: prompt required")
	}
	if strings.TrimSpace(cfg.Model) == "" {
		return Result{}, errors.New("eval: model required")
	}
	if cfg.Kind == "" {
		cfg.Kind = "compatible"
	}
	cfg.BaseURL = strings.TrimRight(cfg.BaseURL, "/")
	if cfg.Kind == "compatible" && cfg.BaseURL == "" {
		return Result{}, errors.New("eval: endpoint required")
	}
	if cfg.MaxSteps <= 0 {
		cfg.MaxSteps = DefaultMaxSteps
	}
	if cfg.CommandTimeout <= 0 {
		cfg.CommandTimeout = DefaultCommandTimeout
	}
	if cfg.MaxSubagents <= 0 {
		cfg.MaxSubagents = DefaultMaxSubagents
	}
	if cfg.SystemPrompt == "" {
		cfg.SystemPrompt = DefaultSystemPrompt
	}
	logf := cfg.Log
	if logf == nil {
		logf = func(string) {}
	}
	provider, err := newProvider(cfg)
	if err != nil {
		return Result{Model: cfg.Model}, err
	}
	info := modelInfo(ctx, cfg, logf)
	if tuner, ok := provider.(interface{ Tune(string, int, int) }); ok {
		effort := cfg.Effort
		if effort != "" && len(info.Efforts) > 0 && !slices.Contains(info.Efforts, effort) {
			logf(fmt.Sprintf("effort %q not offered by the API; using the default", effort))
			effort = ""
		}
		tuner.Tune(effort, info.MaxOutput, info.ContextWindow)
	}
	meter, err := agent.NewMeter(nil, "")
	if err != nil {
		return Result{Model: cfg.Model}, err
	}
	metered := &agent.MeteredProvider{Provider: provider, Meter: meter, Price: agent.Price{Known: false}}
	workspace, err := agent.OpenWorkspace(cfg.Dir)
	if err != nil {
		return Result{Model: cfg.Model}, fmt.Errorf("eval: open workspace: %w", err)
	}
	defer func() { _ = workspace.Close() }()
	tools := append(workspace.Tools(), agent.CommandToolWithTimeout(cfg.Dir, cfg.CommandTimeout))
	compactor := agent.Compactor{Provider: metered, Limit: agent.CompactLimit(info, 0), OnCompact: func(before, after int) {
		logf(fmt.Sprintf("conversation compacted: %d -> %d tokens", before, after))
	}}
	if cfg.Delegate {
		base := append([]agent.Tool(nil), tools...)
		tools = append(tools, agent.DelegateTool(metered, base, allowAll{}, cfg.MaxSubagents, nil, &compactor, nil, nil, nil))
	}
	engine := agent.Engine{
		Provider:  metered,
		Tools:     tools,
		Approver:  allowAll{},
		MaxSteps:  cfg.MaxSteps,
		Compactor: &compactor,
		OnTool: func(call agent.Call, status, result string) {
			logf(fmt.Sprintf("%s %s %s: %s", call.Name, status, brief(string(call.Arguments), 200), brief(result, 160)))
		},
	}
	messages, runErr := engine.Run(ctx, []agent.Message{{Role: "system", Text: cfg.SystemPrompt}}, cfg.Prompt)
	state := meter.Snapshot()
	result := Result{Model: cfg.Model, InputTokens: state.InputTokens, OutputTokens: state.OutputTokens, CostMicros: state.CostMicros, CostKnown: state.CostKnown}
	for _, m := range messages {
		if m.Role != "assistant" {
			continue
		}
		result.Steps++
		result.ToolCalls += len(m.Calls)
		if text := strings.TrimSpace(m.Text); text != "" {
			result.Final = m.Text
		}
	}
	if runErr != nil {
		result.Error = runErr.Error()
		return result, runErr
	}
	return result, nil
}

// allowAll authorizes every tool call: an evaluation has no human to ask.
type allowAll struct{}

func (allowAll) Approve(context.Context, agent.Call) (bool, error) { return true, nil }

func newProvider(cfg Config) (agent.Provider, error) {
	switch cfg.Kind {
	case "openai":
		base := cfg.BaseURL
		if base == "" {
			base = "https://api.openai.com/v1"
		}
		return &agent.OpenAIProvider{BaseURL: base, Model: cfg.Model, Key: cfg.Key, StreamUsage: true, AllowInsecureHTTP: cfg.AllowInsecureHTTP}, nil
	case "compatible":
		return &agent.OpenAIProvider{BaseURL: cfg.BaseURL, Model: cfg.Model, Key: cfg.Key, StreamUsage: true, AllowInsecureHTTP: cfg.AllowInsecureHTTP}, nil
	case "anthropic":
		base := cfg.BaseURL
		if base == "" {
			base = "https://api.anthropic.com/v1"
		}
		return &agent.AnthropicProvider{BaseURL: base, Model: cfg.Model, Key: cfg.Key, AllowInsecureHTTP: cfg.AllowInsecureHTTP}, nil
	case "google":
		base := cfg.BaseURL
		if base == "" {
			base = "https://generativelanguage.googleapis.com/v1beta"
		}
		return &agent.GeminiProvider{BaseURL: base, Model: cfg.Model, Key: cfg.Key, AllowInsecureHTTP: cfg.AllowInsecureHTTP}, nil
	}
	return nil, fmt.Errorf("eval: unsupported provider kind %q", cfg.Kind)
}

// modelInfo asks the API about the chosen model, the same way the native
// driver does. A failure is not fatal: the flags and the defaults stand.
func modelInfo(ctx context.Context, cfg Config, logf func(string)) agent.ModelInfo {
	info := agent.ModelInfo{ID: cfg.Model, ContextWindow: cfg.ContextWindow, MaxOutput: cfg.MaxOutput}
	call, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	models, err := agent.ListModels(call, cfg.Kind, cfg.BaseURL, cfg.Key, cfg.AllowInsecureHTTP)
	if err != nil {
		logf("model list unavailable: " + err.Error())
	} else {
		found := false
		for _, m := range models {
			if m.ID != cfg.Model {
				continue
			}
			found = true
			info.Efforts = m.Efforts
			if info.ContextWindow <= 0 {
				info.ContextWindow = m.ContextWindow
			}
			if info.MaxOutput <= 0 {
				info.MaxOutput = m.MaxOutput
			}
			break
		}
		if !found {
			logf(fmt.Sprintf("model %q is not in the API list; keeping the defaults", cfg.Model))
		}
	}
	logf(fmt.Sprintf("model %s: context %d, max output %d, efforts %v", cfg.Model, info.ContextWindow, info.MaxOutput, info.Efforts))
	return info
}

// brief keeps a log line short and free of line breaks.
func brief(text string, limit int) string {
	text = strings.Join(strings.Fields(text), " ")
	if len(text) <= limit {
		return text
	}
	return text[:limit] + "…"
}
