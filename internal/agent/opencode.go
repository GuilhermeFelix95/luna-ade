package agent

import (
	"context"
	"net/http"
	"strings"
)

const (
	// OpenCodeZenBaseURL is the pay-as-you-go OpenCode inference endpoint.
	OpenCodeZenBaseURL = "https://opencode.ai/inference/v1"
	// OpenCodeGoBaseURL is the subscription-based OpenCode Go endpoint.
	OpenCodeGoBaseURL = "https://opencode.ai/inference/go/v1"

	openCodeSessionHeader = "x-opencode-session"
)

func applyHeaders(dst http.Header, extra map[string]string) {
	for k, v := range extra {
		if k != "" && v != "" {
			dst.Set(k, v)
		}
	}
}

// OpenCodeProvider routes OpenCode Zen and OpenCode Go models to the right
// native Luna adapter and attaches the required per-session routing header.
type OpenCodeProvider struct {
	BaseURL   string
	Model     string
	Key       string
	SessionID string
	Client    *http.Client
	Effort    string
	MaxTokens int
	Window    int
}

// Tune sets reasoning effort, max output tokens, and model context window.
func (p *OpenCodeProvider) Tune(effort string, maxOutput, window int) {
	p.Effort = effort
	p.MaxTokens = min(maxOutput, maxOutputTokens)
	p.Window = window
}

// SetSession sets the conversation identifier sent in x-opencode-session.
func (p *OpenCodeProvider) SetSession(sessionID string) {
	p.SessionID = strings.TrimSpace(sessionID)
}

func (p *OpenCodeProvider) headers() map[string]string {
	if p.SessionID == "" {
		return nil
	}
	return map[string]string{openCodeSessionHeader: p.SessionID}
}

func (p *OpenCodeProvider) baseURL() string {
	base := strings.TrimRight(strings.TrimSpace(p.BaseURL), "/")
	if base == "" {
		return OpenCodeZenBaseURL
	}
	return base
}

func (p *OpenCodeProvider) delegate() Provider {
	base := p.baseURL()
	headers := p.headers()
	model := strings.ToLower(p.Model)
	switch {
	case strings.Contains(model, "claude"):
		return &AnthropicProvider{
			BaseURL:   base,
			Model:     p.Model,
			Key:       p.Key,
			Client:    p.Client,
			MaxTokens: p.MaxTokens,
			Window:    p.Window,
			Headers:   headers,
		}
	case strings.Contains(model, "gemini"):
		return &GeminiProvider{
			BaseURL: base,
			Model:   p.Model,
			Key:     p.Key,
			Client:  p.Client,
			Headers: headers,
		}
	case strings.Contains(model, "codex") || strings.Contains(model, "gpt-5") || strings.HasPrefix(model, "o3") || strings.HasPrefix(model, "o4"):
		return &OpenAIResponsesProvider{
			BaseURL:   base,
			Model:     p.Model,
			Key:       p.Key,
			Client:    p.Client,
			Effort:    p.Effort,
			MaxTokens: p.MaxTokens,
			Window:    p.Window,
			Headers:   headers,
		}
	default:
		return &OpenAIProvider{
			BaseURL:     base,
			Model:       p.Model,
			Key:         p.Key,
			Client:      p.Client,
			StreamUsage: true,
			Effort:      p.Effort,
			MaxTokens:   p.MaxTokens,
			Window:      p.Window,
			Headers:     headers,
		}
	}
}

// Complete sends a single non-streaming request via the selected native adapter.
func (p *OpenCodeProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	return p.delegate().Complete(ctx, messages, tools)
}

// Stream sends a streaming request when supported by the selected native adapter.
func (p *OpenCodeProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	d := p.delegate()
	if s, ok := d.(StreamingProvider); ok {
		return s.Stream(ctx, messages, tools, onText)
	}
	return d.Complete(ctx, messages, tools)
}
