package agent

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
)

// AnthropicProvider implements the native Messages API.
type AnthropicProvider struct {
	BaseURL, Model, Key string
	Client              *http.Client
	MaxTokens           int
	Window              int // 0 when unknown
	// AllowInsecureHTTP is for the evaluation binary only: it accepts a plain
	// HTTP endpoint outside loopback. The product never sets it.
	AllowInsecureHTTP bool
	Headers           map[string]string
}
type anthropicBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text,omitempty"`
	ID        string          `json:"id,omitempty"`
	Name      string          `json:"name,omitempty"`
	Input     json.RawMessage `json:"input,omitempty"`
	ToolUseID string          `json:"tool_use_id,omitempty"`
	Content   string          `json:"content,omitempty"`
	Source    *anthropicImage `json:"source,omitempty"`
}
type anthropicImage struct {
	Type      string `json:"type"`
	MediaType string `json:"media_type"`
	Data      string `json:"data"`
}
type anthropicMessage struct {
	Role       string           `json:"role"`
	Content    []anthropicBlock `json:"content"`
	RawContent json.RawMessage  `json:"-"`
}

func (m anthropicMessage) MarshalJSON() ([]byte, error) {
	content := m.RawContent
	if len(content) == 0 {
		var err error
		content, err = json.Marshal(m.Content)
		if err != nil {
			return nil, err
		}
	}
	return json.Marshal(struct {
		Role    string          `json:"role"`
		Content json.RawMessage `json:"content"`
	}{m.Role, content})
}

type anthropicCacheControl struct {
	Type string `json:"type"`
}

type anthropicSystemBlock struct {
	Type         string                 `json:"type"`
	Text         string                 `json:"text"`
	CacheControl *anthropicCacheControl `json:"cache_control,omitempty"`
}

type anthropicTool struct {
	Name         string                 `json:"name"`
	Description  string                 `json:"description,omitempty"`
	InputSchema  json.RawMessage        `json:"input_schema"`
	CacheControl *anthropicCacheControl `json:"cache_control,omitempty"`
}

func (p *AnthropicProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	base := p.BaseURL
	if base == "" {
		base = "https://api.anthropic.com/v1"
	}
	if err := validateEndpoint(base, p.AllowInsecureHTTP); err != nil {
		return Message{}, err
	}
	if strings.TrimSpace(p.Model) == "" || p.Key == "" {
		return Message{}, errors.New("agent: model and API key required")
	}
	var system []string
	apiMessages := make([]anthropicMessage, 0, len(messages))
	for _, m := range messages {
		if m.Role == "system" {
			system = append(system, m.Text)
			continue
		}
		if m.Role == "tool" {
			if m.CallID == "" {
				return Message{}, errors.New("agent: tool result ID required")
			}
			block := anthropicBlock{Type: "tool_result", ToolUseID: m.CallID, Content: m.Text}
			if len(apiMessages) > 0 && apiMessages[len(apiMessages)-1].Role == "user" {
				last := &apiMessages[len(apiMessages)-1]
				last.Content = append(last.Content, block)
			} else {
				apiMessages = append(apiMessages, anthropicMessage{Role: "user", Content: []anthropicBlock{block}})
			}
			continue
		}
		if m.Role != "user" && m.Role != "assistant" {
			return Message{}, errors.New("agent: unsupported message role")
		}
		if m.Role == "assistant" && len(m.ProviderData) > 0 {
			var blocks []json.RawMessage
			if err := json.Unmarshal(m.ProviderData, &blocks); err != nil {
				return Message{}, errors.New("agent: invalid provider data")
			}
			apiMessages = append(apiMessages, anthropicMessage{Role: m.Role, RawContent: m.ProviderData})
			continue
		}
		blocks := []anthropicBlock{}
		if m.Text != "" {
			blocks = append(blocks, anthropicBlock{Type: "text", Text: m.Text})
		}
		for _, image := range m.Images {
			if m.Role != "user" {
				return Message{}, errors.New("agent: images require user role")
			}
			blocks = append(blocks, anthropicBlock{Type: "text", Text: "[" + image.Mark + "]"}, anthropicBlock{Type: "image", Source: &anthropicImage{Type: "base64", MediaType: image.Mime, Data: base64.StdEncoding.EncodeToString(image.Data)}})
		}
		for _, call := range m.Calls {
			if !json.Valid(call.Arguments) {
				return Message{}, errors.New("agent: invalid tool arguments")
			}
			blocks = append(blocks, anthropicBlock{Type: "tool_use", ID: call.ID, Name: call.Name, Input: call.Arguments})
		}
		apiMessages = append(apiMessages, anthropicMessage{Role: m.Role, Content: blocks})
	}
	apiTools := make([]anthropicTool, 0, len(tools))
	for _, tool := range tools {
		if !json.Valid(tool.Schema) {
			return Message{}, errors.New("agent: invalid tool schema")
		}
		apiTools = append(apiTools, anthropicTool{Name: tool.Name, Description: tool.Description, InputSchema: tool.Schema})
	}
	if len(apiTools) > 0 {
		apiTools[len(apiTools)-1].CacheControl = &anthropicCacheControl{Type: "ephemeral"}
	}
	var systemBlocks []anthropicSystemBlock
	if joined := strings.Join(system, "\n\n"); joined != "" {
		systemBlocks = []anthropicSystemBlock{{
			Type:         "text",
			Text:         joined,
			CacheControl: &anthropicCacheControl{Type: "ephemeral"},
		}}
	}
	max := p.MaxTokens
	if max <= 0 {
		max = 8192
	}
	max = fit(max, p.Window, messages)
	request := struct {
		Model     string                 `json:"model"`
		MaxTokens int                    `json:"max_tokens"`
		System    []anthropicSystemBlock `json:"system,omitempty"`
		Messages  []anthropicMessage     `json:"messages"`
		Tools     []anthropicTool        `json:"tools,omitempty"`
	}{p.Model, max, systemBlocks, apiMessages, apiTools}
	payload, err := json.Marshal(request)
	if err != nil {
		return Message{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/messages", bytes.NewReader(payload))
	if err != nil {
		return Message{}, errors.New("agent: invalid endpoint")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", p.Key)
	req.Header.Set("anthropic-version", "2023-06-01")
	applyHeaders(req.Header, p.Headers)
	client := &http.Client{Timeout: requestTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if p.Client != nil {
		copyClient := *p.Client
		copyClient.CheckRedirect = client.CheckRedirect
		client = &copyClient
	}
	res, err := client.Do(req)
	if err != nil {
		return Message{}, fmt.Errorf("agent: provider request failed: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return Message{}, refusal(res)
	}
	var response struct {
		Usage *struct {
			Input       *int64 `json:"input_tokens"`
			Output      *int64 `json:"output_tokens"`
			CacheRead   int64  `json:"cache_read_input_tokens"`
			CacheCreate int64  `json:"cache_creation_input_tokens"`
		} `json:"usage"`
		Content    json.RawMessage `json:"content"`
		StopReason string          `json:"stop_reason"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&response); err != nil {
		return Message{}, errors.New("agent: invalid provider response")
	}
	if response.StopReason != "" && response.StopReason != "end_turn" && response.StopReason != "stop_sequence" && response.StopReason != "tool_use" {
		return Message{}, stopError(response.StopReason)
	}
	out := Message{Role: "assistant"}
	if u := response.Usage; u != nil && u.Input != nil && u.Output != nil && *u.Input >= 0 && u.CacheRead >= 0 && u.CacheCreate >= 0 && *u.Input <= math.MaxInt64-u.CacheRead && *u.Input+u.CacheRead <= math.MaxInt64-u.CacheCreate {
		out.Usage = &Usage{InputTokens: *u.Input + u.CacheRead + u.CacheCreate, OutputTokens: *u.Output, CachedTokens: u.CacheRead}
	}
	var blocks []anthropicBlock
	if err := json.Unmarshal(response.Content, &blocks); err != nil {
		return Message{}, errors.New("agent: invalid provider content")
	}
	out.ProviderData = append(json.RawMessage(nil), response.Content...)
	for _, block := range blocks {
		switch block.Type {
		case "text":
			out.Text += block.Text
		case "tool_use":
			if block.ID == "" || block.Name == "" || !json.Valid(block.Input) {
				return Message{}, errors.New("agent: invalid provider tool call")
			}
			out.Calls = append(out.Calls, Call{ID: block.ID, Name: block.Name, Arguments: block.Input})
		case "thinking", "redacted_thinking":
			// Opaque provider blocks must be included unchanged on the next request.
		default:
			return Message{}, errors.New("agent: unsupported provider content")
		}
	}
	return out, nil
}

// Stream emits text while retaining complete native tool and reasoning blocks.
func (p *AnthropicProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	cp := *p
	client := http.Client{Timeout: requestTimeout}
	if p.Client != nil {
		client = *p.Client
	}
	base := client.Transport
	if base == nil {
		base = http.DefaultTransport
	}
	client.Transport = &streamTransport{base: base, transform: func(r *http.Request) error { return streamJSON(r, false) }, decode: func(r io.Reader) ([]byte, error) { return decodeAnthropicStream(r, onText) }}
	cp.Client = &client
	return cp.Complete(ctx, messages, tools)
}

// Tune sets the output limit; this adapter has no effort setting yet.
func (p *AnthropicProvider) Tune(_ string, maxOutput, window int) {
	p.Window = window
	p.MaxTokens = min(maxOutput, maxOutputTokens)
}
