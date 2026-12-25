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
	"net/url"
	"strings"
)

type GeminiProvider struct {
	BaseURL, Model, Key string
	MaxTokens, Window   int
	Client              *http.Client
	// AllowInsecureHTTP is for the evaluation binary only: it accepts a plain
	// HTTP endpoint outside loopback. The product never sets it.
	AllowInsecureHTTP bool
	Headers           map[string]string
}

// Tune sets max output tokens and model context window for Gemini requests.
func (p *GeminiProvider) Tune(_ string, maxOutput, window int) {
	if maxOutput > 0 {
		p.MaxTokens = min(maxOutput, maxOutputTokens)
	}
	p.Window = window
}

type geminiCall struct {
	Name string          `json:"name"`
	Args json.RawMessage `json:"args"`
}
type geminiResult struct {
	Name     string            `json:"name"`
	Response map[string]string `json:"response"`
}
type geminiPart struct {
	Text             string        `json:"text,omitempty"`
	FunctionCall     *geminiCall   `json:"functionCall,omitempty"`
	FunctionResponse *geminiResult `json:"functionResponse,omitempty"`
	Thought          bool          `json:"thought,omitempty"`
	ThoughtSignature string        `json:"thoughtSignature,omitempty"`
	InlineData       *geminiImage  `json:"inlineData,omitempty"`
}
type geminiImage struct {
	MimeType string `json:"mimeType"`
	Data     string `json:"data"`
}
type geminiContent struct {
	Role     string          `json:"role"`
	Parts    []geminiPart    `json:"parts"`
	RawParts json.RawMessage `json:"-"`
}

func (c geminiContent) MarshalJSON() ([]byte, error) {
	parts := c.RawParts
	if len(parts) == 0 {
		var err error
		parts, err = json.Marshal(c.Parts)
		if err != nil {
			return nil, err
		}
	}
	return json.Marshal(struct {
		Role  string          `json:"role"`
		Parts json.RawMessage `json:"parts"`
	}{c.Role, parts})
}
func (c *geminiContent) UnmarshalJSON(data []byte) error {
	var raw struct {
		Role  string          `json:"role"`
		Parts json.RawMessage `json:"parts"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.Role = raw.Role
	c.RawParts = append(json.RawMessage(nil), raw.Parts...)
	if len(raw.Parts) == 0 {
		return nil
	}
	return json.Unmarshal(raw.Parts, &c.Parts)
}

func (p *GeminiProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	base := p.BaseURL
	if base == "" {
		base = "https://generativelanguage.googleapis.com/v1beta"
	}
	if err := validateEndpoint(base, p.AllowInsecureHTTP); err != nil {
		return Message{}, err
	}
	if p.Model == "" || p.Key == "" {
		return Message{}, errors.New("agent: model and API key required")
	}
	var system []string
	contents := []geminiContent{}
	callNames := map[string]string{}
	for _, m := range messages {
		if m.Role == "system" {
			system = append(system, m.Text)
			continue
		}
		if m.Role == "tool" {
			name := callNames[m.CallID]
			if name == "" {
				return Message{}, errors.New("agent: unknown tool result")
			}
			part := geminiPart{FunctionResponse: &geminiResult{Name: name, Response: map[string]string{"result": m.Text}}}
			if len(contents) > 0 && contents[len(contents)-1].Role == "user" {
				contents[len(contents)-1].Parts = append(contents[len(contents)-1].Parts, part)
			} else {
				contents = append(contents, geminiContent{Role: "user", Parts: []geminiPart{part}})
			}
			continue
		}
		if m.Role != "user" && m.Role != "assistant" {
			return Message{}, errors.New("agent: unsupported message role")
		}
		role := m.Role
		if role == "assistant" {
			role = "model"
		}
		parts := []geminiPart{}
		if len(m.ProviderData) > 0 {
			var rawParts []json.RawMessage
			if err := json.Unmarshal(m.ProviderData, &rawParts); err != nil {
				return Message{}, errors.New("agent: invalid provider data")
			}
			for _, call := range m.Calls {
				callNames[call.ID] = call.Name
			}
			contents = append(contents, geminiContent{Role: role, RawParts: m.ProviderData})
			continue
		} else {
			if m.Text != "" {
				parts = append(parts, geminiPart{Text: m.Text})
			}
			for _, image := range m.Images {
				if m.Role != "user" {
					return Message{}, errors.New("agent: images require user role")
				}
				parts = append(parts, geminiPart{Text: "[" + image.Mark + "]"}, geminiPart{InlineData: &geminiImage{MimeType: image.Mime, Data: base64.StdEncoding.EncodeToString(image.Data)}})
			}
			for _, call := range m.Calls {
				if !json.Valid(call.Arguments) {
					return Message{}, errors.New("agent: invalid tool arguments")
				}
				parts = append(parts, geminiPart{FunctionCall: &geminiCall{Name: call.Name, Args: call.Arguments}})
			}
		}
		for _, call := range m.Calls {
			callNames[call.ID] = call.Name
		}
		contents = append(contents, geminiContent{Role: role, Parts: parts})
	}
	declarations := []map[string]any{}
	for _, tool := range tools {
		if !json.Valid(tool.Schema) {
			return Message{}, errors.New("agent: invalid tool schema")
		}
		declarations = append(declarations, map[string]any{"name": tool.Name, "description": tool.Description, "parametersJsonSchema": tool.Schema})
	}
	request := map[string]any{"contents": contents}
	if len(system) > 0 {
		request["systemInstruction"] = map[string]any{"parts": []geminiPart{{Text: strings.Join(system, "\n\n")}}}
	}
	if len(declarations) > 0 {
		request["tools"] = []any{map[string]any{"functionDeclarations": declarations}}
	}
	payload, err := json.Marshal(request)
	if err != nil {
		return Message{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/models/"+url.PathEscape(p.Model)+":generateContent", bytes.NewReader(payload))
	if err != nil {
		return Message{}, errors.New("agent: invalid endpoint")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", p.Key)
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
			Input    *int64 `json:"promptTokenCount"`
			Output   *int64 `json:"candidatesTokenCount"`
			Thoughts int64  `json:"thoughtsTokenCount"`
			Cached   int64  `json:"cachedContentTokenCount"`
		} `json:"usageMetadata"`
		Candidates []struct {
			Content      geminiContent `json:"content"`
			FinishReason string        `json:"finishReason"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&response); err != nil {
		return Message{}, errors.New("agent: invalid provider response")
	}
	if len(response.Candidates) == 0 {
		return Message{}, errors.New("agent: provider returned no candidates")
	}
	candidate := response.Candidates[0]
	if candidate.FinishReason != "STOP" && candidate.FinishReason != "" {
		return Message{}, stopError(candidate.FinishReason)
	}
	out := Message{Role: "assistant"}
	if u := response.Usage; u != nil && u.Input != nil && u.Output != nil && *u.Output >= 0 && u.Thoughts >= 0 && *u.Output <= math.MaxInt64-u.Thoughts {
		out.Usage = &Usage{InputTokens: *u.Input, OutputTokens: *u.Output + u.Thoughts, CachedTokens: u.Cached}
	}
	for _, part := range candidate.Content.Parts {
		if !part.Thought {
			out.Text += part.Text
		}
		if part.FunctionCall != nil {
			if part.FunctionCall.Name == "" || !json.Valid(part.FunctionCall.Args) {
				return Message{}, errors.New("agent: invalid provider tool call")
			}
			uid, err := randomID()
			callID := fmt.Sprintf("gemini-%d-%d", len(messages), len(out.Calls))
			if err == nil && uid != "" {
				callID = "gemini-" + uid
			}
			out.Calls = append(out.Calls, Call{ID: callID, Name: part.FunctionCall.Name, Arguments: part.FunctionCall.Args})
		}
	}
	out.ProviderData = append(json.RawMessage(nil), candidate.Content.RawParts...)
	if len(out.ProviderData) == 0 {
		out.ProviderData, err = json.Marshal(candidate.Content.Parts)
	}
	if err != nil {
		return Message{}, err
	}
	return out, nil
}

// Stream emits model text while preserving the opaque provider parts.
func (p *GeminiProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	cp := *p
	client := http.Client{Timeout: requestTimeout}
	if p.Client != nil {
		client = *p.Client
	}
	base := client.Transport
	if base == nil {
		base = http.DefaultTransport
	}
	client.Transport = &streamTransport{base: base, transform: func(r *http.Request) error {
		r.URL.Path = strings.TrimSuffix(r.URL.Path, ":generateContent") + ":streamGenerateContent"
		r.URL.RawPath = ""
		r.URL.RawQuery = "alt=sse"
		return nil
	}, decode: func(r io.Reader) ([]byte, error) { return decodeGeminiStream(r, onText) }}
	cp.Client = &client
	return cp.Complete(ctx, messages, tools)
}
