package agent

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// OpenAIProvider implements the Chat Completions protocol. The key is held in
// memory only. It supports providers that implement the same tool-call format.
type OpenAIProvider struct {
	BaseURL, Model, Key string
	Client              *http.Client
	StreamUsage         bool
	Effort              string
	MaxTokens           int // sent only when the API tells the model's limit
	Window              int // 0 when unknown
	// AllowInsecureHTTP is for the evaluation binary only: it accepts a plain
	// HTTP endpoint outside loopback. The product never sets it.
	AllowInsecureHTTP bool
	Headers           map[string]string
}

// Tune sets the reasoning effort and the output limit of the next requests.
func (p *OpenAIProvider) Tune(effort string, maxOutput, window int) {
	p.Window = window
	p.Effort, p.MaxTokens = effort, min(maxOutput, maxOutputTokens)
}

type openAIMessage struct {
	Role       string          `json:"role"`
	Content    json.RawMessage `json:"content"`
	ToolCallID string          `json:"tool_call_id,omitempty"`
	ToolCalls  []openAICall    `json:"tool_calls,omitempty"`
	// DeepSeek and others reject a tool turn sent back without it.
	ReasoningContent string `json:"reasoning_content,omitempty"`
}
type openAIReasoning struct {
	ReasoningContent string `json:"reasoning_content"`
}
type openAICall struct {
	ID       string         `json:"id"`
	Type     string         `json:"type"`
	Function openAIFunction `json:"function"`
}
type openAIFunction struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}
type openAITool struct {
	Type     string             `json:"type"`
	Function openAIToolFunction `json:"function"`
}
type openAIToolFunction struct {
	Name        string          `json:"name"`
	Description string          `json:"description,omitempty"`
	Parameters  json.RawMessage `json:"parameters"`
}

func (p *OpenAIProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	if err := validateEndpoint(p.BaseURL, p.AllowInsecureHTTP); err != nil {
		return Message{}, err
	}
	if strings.TrimSpace(p.Model) == "" {
		return Message{}, errors.New("agent: model required")
	}
	apiMessages := make([]openAIMessage, 0, len(messages))
	for _, m := range messages {
		switch m.Role {
		case "system", "user", "assistant", "tool":
		default:
			return Message{}, errors.New("agent: unsupported message role")
		}
		content, err := json.Marshal(m.Text)
		if err != nil {
			return Message{}, err
		}
		if len(m.Images) > 0 {
			if m.Role != "user" {
				return Message{}, errors.New("agent: images require user role")
			}
			blocks := []any{map[string]any{"type": "text", "text": m.Text}}
			for _, image := range m.Images {
				blocks = append(blocks, map[string]any{"type": "text", "text": "[" + image.Mark + "]"}, map[string]any{"type": "image_url", "image_url": map[string]any{"url": "data:" + image.Mime + ";base64," + base64.StdEncoding.EncodeToString(image.Data)}})
			}
			content, err = json.Marshal(blocks)
			if err != nil {
				return Message{}, err
			}
		}
		a := openAIMessage{Role: m.Role, Content: content, ToolCallID: m.CallID}
		if m.Role == "assistant" && m.Text == "" && len(m.Calls) > 0 {
			a.Content = json.RawMessage(`null`)
		}
		if m.Role == "assistant" && len(m.ProviderData) > 0 {
			var kept openAIReasoning
			if json.Unmarshal(m.ProviderData, &kept) == nil {
				a.ReasoningContent = kept.ReasoningContent
			}
		}
		for _, call := range m.Calls {
			if !json.Valid(call.Arguments) {
				return Message{}, errors.New("agent: invalid tool arguments")
			}
			a.ToolCalls = append(a.ToolCalls, openAICall{ID: call.ID, Type: "function", Function: openAIFunction{Name: call.Name, Arguments: string(call.Arguments)}})
		}
		apiMessages = append(apiMessages, a)
	}
	apiTools := make([]openAITool, 0, len(tools))
	for _, tool := range tools {
		if !json.Valid(tool.Schema) {
			return Message{}, errors.New("agent: invalid tool schema")
		}
		apiTools = append(apiTools, openAITool{Type: "function", Function: openAIToolFunction{Name: tool.Name, Description: tool.Description, Parameters: tool.Schema}})
	}
	request := struct {
		Model    string          `json:"model"`
		Messages []openAIMessage `json:"messages"`
		Tools    []openAITool    `json:"tools,omitempty"`
		Effort   string          `json:"reasoning_effort,omitempty"`
		Max      int             `json:"max_tokens,omitempty"`
	}{p.Model, apiMessages, apiTools, p.Effort, fit(p.MaxTokens, p.Window, messages)}
	payload, err := json.Marshal(request)
	if err != nil {
		return Message{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(p.BaseURL, "/")+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return Message{}, errors.New("agent: invalid endpoint")
	}
	req.Header.Set("Content-Type", "application/json")
	if p.Key != "" {
		req.Header.Set("Authorization", "Bearer "+p.Key)
	}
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
			PromptTokens     *int64 `json:"prompt_tokens"`
			CompletionTokens *int64 `json:"completion_tokens"`
			PromptDetails    struct {
				CachedTokens int64 `json:"cached_tokens"`
			} `json:"prompt_tokens_details"`
		} `json:"usage"`
		Choices []struct {
			Message      openAIMessage `json:"message"`
			FinishReason string        `json:"finish_reason"`
		} `json:"choices"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&response); err != nil {
		return Message{}, errors.New("agent: invalid provider response")
	}
	if len(response.Choices) == 0 {
		return Message{}, errors.New("agent: provider returned no choices")
	}
	if reason := response.Choices[0].FinishReason; reason != "" && reason != "stop" && reason != "tool_calls" {
		return Message{}, stopError(reason)
	}
	out := Message{Role: "assistant"}
	if response.Usage != nil && response.Usage.PromptTokens != nil && response.Usage.CompletionTokens != nil {
		out.Usage = &Usage{InputTokens: *response.Usage.PromptTokens, OutputTokens: *response.Usage.CompletionTokens, CachedTokens: response.Usage.PromptDetails.CachedTokens}
	}
	selected := response.Choices[0].Message
	if len(selected.Content) > 0 && string(selected.Content) != "null" {
		if err := json.Unmarshal(selected.Content, &out.Text); err != nil {
			return Message{}, errors.New("agent: invalid provider text")
		}
	}
	if selected.ReasoningContent != "" {
		out.ProviderData, _ = json.Marshal(openAIReasoning{selected.ReasoningContent})
	}
	for i, call := range selected.ToolCalls {
		// Servers differ: no type, no id, or "" for a call without arguments.
		name, arguments := call.Function.Name, strings.TrimSpace(call.Function.Arguments)
		if arguments == "" {
			arguments = "{}"
		}
		if call.ID == "" {
			id, err := randomID()
			if err != nil {
				return Message{}, err
			}
			call.ID = fmt.Sprintf("call_%d_%s", i, id[:12])
		}
		switch {
		case call.Type != "" && call.Type != "function":
			return Message{}, &badCall{fmt.Sprintf("tipo %.40q não suportado", call.Type)}
		case name == "":
			return Message{}, &badCall{"sem o nome da ferramenta"}
		case !json.Valid([]byte(arguments)):
			return Message{}, &badCall{fmt.Sprintf("os argumentos de %.64s não são JSON válido (%d bytes)", name, len(arguments))}
		}
		out.Calls = append(out.Calls, Call{ID: call.ID, Name: name, Arguments: json.RawMessage(arguments)})
	}
	return out, nil
}

// Stream emits text chunks while retaining the complete validated tool calls.
func (p *OpenAIProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	cp := *p
	client := http.Client{Timeout: requestTimeout}
	if p.Client != nil {
		client = *p.Client
	}
	base := client.Transport
	if base == nil {
		base = http.DefaultTransport
	}
	client.Transport = &streamTransport{base: base, transform: func(r *http.Request) error { return streamJSON(r, p.StreamUsage) }, decode: func(r io.Reader) ([]byte, error) { return decodeOpenAIStream(r, onText) }}
	cp.Client = &client
	return cp.Complete(ctx, messages, tools)
}
