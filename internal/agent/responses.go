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

// OpenAIResponsesProvider implements the OpenAI Responses API (/responses),
// used by Codex (ChatGPT backend) and newer OpenAI models.
type OpenAIResponsesProvider struct {
	BaseURL   string
	Model     string
	Key       string
	Client    *http.Client
	Effort    string
	MaxTokens int
	Window    int
	Headers   map[string]string
}

// Tune sets reasoning effort, max output tokens, and model context window.
func (p *OpenAIResponsesProvider) Tune(effort string, maxOutput, window int) {
	p.Window = window
	p.Effort, p.MaxTokens = effort, min(maxOutput, maxOutputTokens)
}

type responsesInputItem struct {
	Type      string          `json:"type"`
	Role      string          `json:"role,omitempty"`
	Content   json.RawMessage `json:"content,omitempty"`
	CallID    string          `json:"call_id,omitempty"`
	Name      string          `json:"name,omitempty"`
	Arguments string          `json:"arguments,omitempty"`
	Output    string          `json:"output,omitempty"`
}

type responsesTool struct {
	Type        string          `json:"type"`
	Name        string          `json:"name"`
	Description string          `json:"description,omitempty"`
	Parameters  json.RawMessage `json:"parameters"`
}

type responsesUsage struct {
	InputTokens  int64 `json:"input_tokens"`
	OutputTokens int64 `json:"output_tokens"`
	InputDetails struct {
		CachedTokens int64 `json:"cached_tokens"`
	} `json:"input_tokens_details"`
}

type responsesOutputItem struct {
	Type      string `json:"type"`
	ID        string `json:"id"`
	CallID    string `json:"call_id"`
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
	Content   []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
}

type responsesBody struct {
	Status            string                `json:"status"`
	Output            []responsesOutputItem `json:"output"`
	Usage             *responsesUsage       `json:"usage"`
	IncompleteDetails *struct {
		Reason string `json:"reason"`
	} `json:"incomplete_details"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (p *OpenAIResponsesProvider) buildPayload(messages []Message, tools []Tool, stream bool) ([]byte, error) {
	if err := ValidateEndpoint(p.BaseURL); err != nil {
		return nil, err
	}
	if strings.TrimSpace(p.Model) == "" {
		return nil, errors.New("agent: model required")
	}
	var instructions []string
	input := make([]responsesInputItem, 0, len(messages))
	for _, m := range messages {
		switch m.Role {
		case "system":
			if strings.TrimSpace(m.Text) != "" {
				instructions = append(instructions, m.Text)
			}
		case "user":
			if len(m.Images) > 0 {
				parts := []any{map[string]any{"type": "input_text", "text": m.Text}}
				for _, img := range m.Images {
					parts = append(parts,
						map[string]any{"type": "input_text", "text": "[" + img.Mark + "]"},
						map[string]any{"type": "input_image", "image_url": "data:" + img.Mime + ";base64," + base64.StdEncoding.EncodeToString(img.Data)},
					)
				}
				raw, err := json.Marshal(parts)
				if err != nil {
					return nil, err
				}
				input = append(input, responsesInputItem{Type: "message", Role: "user", Content: raw})
			} else {
				raw, err := json.Marshal([]map[string]string{{"type": "input_text", "text": m.Text}})
				if err != nil {
					return nil, err
				}
				input = append(input, responsesInputItem{Type: "message", Role: "user", Content: raw})
			}
		case "assistant":
			if m.Text != "" {
				raw, err := json.Marshal([]map[string]string{{"type": "output_text", "text": m.Text}})
				if err != nil {
					return nil, err
				}
				input = append(input, responsesInputItem{Type: "message", Role: "assistant", Content: raw})
			}
			for _, call := range m.Calls {
				args := strings.TrimSpace(string(call.Arguments))
				if args == "" {
					args = "{}"
				}
				input = append(input, responsesInputItem{
					Type:      "function_call",
					CallID:    call.ID,
					Name:      call.Name,
					Arguments: args,
				})
			}
		case "tool":
			if m.CallID == "" {
				return nil, errors.New("agent: tool result ID required")
			}
			input = append(input, responsesInputItem{
				Type:   "function_call_output",
				CallID: m.CallID,
				Output: m.Text,
			})
		default:
			return nil, errors.New("agent: unsupported message role")
		}
	}
	apiTools := make([]responsesTool, 0, len(tools))
	for _, tool := range tools {
		if !json.Valid(tool.Schema) {
			return nil, errors.New("agent: invalid tool schema")
		}
		apiTools = append(apiTools, responsesTool{
			Type:        "function",
			Name:        tool.Name,
			Description: tool.Description,
			Parameters:  tool.Schema,
		})
	}
	req := map[string]any{
		"model": p.Model,
		"input": input,
		"store": false,
	}
	if len(instructions) > 0 {
		req["instructions"] = strings.Join(instructions, "\n\n")
	}
	if len(apiTools) > 0 {
		req["tools"] = apiTools
	}
	if p.Effort != "" {
		req["reasoning"] = map[string]string{"effort": p.Effort}
	}
	if maxOut := fit(p.MaxTokens, p.Window, messages); maxOut >= 16 {
		req["max_output_tokens"] = maxOut
	}
	if stream {
		req["stream"] = true
	}
	return json.Marshal(req)
}

func (p *OpenAIResponsesProvider) doRequest(ctx context.Context, payload []byte) (*http.Response, error) {
	endpoint := strings.TrimRight(p.BaseURL, "/") + "/responses"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return nil, errors.New("agent: invalid endpoint")
	}
	req.Header.Set("Content-Type", "application/json")
	if p.Key != "" {
		req.Header.Set("Authorization", "Bearer "+p.Key)
	}
	applyHeaders(req.Header, p.Headers)
	client := &http.Client{
		Timeout:       requestTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	if p.Client != nil {
		copyClient := *p.Client
		copyClient.CheckRedirect = client.CheckRedirect
		client = &copyClient
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("agent: provider request failed: %w", err)
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		defer res.Body.Close()
		return nil, refusal(res)
	}
	return res, nil
}

func decodeResponsesBody(body responsesBody) (Message, error) {
	if body.Status == "failed" {
		return Message{}, errors.New("agent: provider response failed")
	}
	if body.Status == "incomplete" && body.IncompleteDetails != nil {
		if body.IncompleteDetails.Reason == "max_output_tokens" {
			return Message{}, stopError("length")
		}
		if body.IncompleteDetails.Reason == "content_filter" {
			return Message{}, stopError("content_filter")
		}
	}
	out := Message{Role: "assistant"}
	if body.Usage != nil {
		out.Usage = &Usage{
			InputTokens:  body.Usage.InputTokens,
			OutputTokens: body.Usage.OutputTokens,
			CachedTokens: body.Usage.InputDetails.CachedTokens,
		}
	}
	var text strings.Builder
	for i, item := range body.Output {
		switch item.Type {
		case "message":
			for _, part := range item.Content {
				if part.Type == "output_text" || part.Type == "text" {
					text.WriteString(part.Text)
				}
			}
		case "function_call":
			args := strings.TrimSpace(item.Arguments)
			if args == "" {
				args = "{}"
			}
			if item.Name == "" || !json.Valid([]byte(args)) {
				return Message{}, &badCall{fmt.Sprintf("chamada inválida de %.64s", item.Name)}
			}
			callID := item.CallID
			if callID == "" {
				callID = item.ID
			}
			if callID == "" {
				callID = fmt.Sprintf("call_%d", i+1)
			}
			out.Calls = append(out.Calls, Call{ID: callID, Name: item.Name, Arguments: json.RawMessage(args)})
		}
	}
	out.Text = text.String()
	return out, nil
}

// Complete sends a non-streaming request to /responses.
func (p *OpenAIResponsesProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	payload, err := p.buildPayload(messages, tools, false)
	if err != nil {
		return Message{}, err
	}
	res, err := p.doRequest(ctx, payload)
	if err != nil {
		return Message{}, err
	}
	defer res.Body.Close()
	var body responsesBody
	if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&body); err != nil {
		return Message{}, errors.New("agent: invalid provider response")
	}
	return decodeResponsesBody(body)
}

// Stream sends a streaming SSE request to /responses and invokes onText for each delta.
func (p *OpenAIResponsesProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	payload, err := p.buildPayload(messages, tools, true)
	if err != nil {
		return Message{}, err
	}
	res, err := p.doRequest(ctx, payload)
	if err != nil {
		return Message{}, err
	}
	defer res.Body.Close()
	if !strings.HasPrefix(strings.ToLower(res.Header.Get("Content-Type")), "text/event-stream") {
		var body responsesBody
		if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&body); err != nil {
			return Message{}, errors.New("agent: invalid provider response")
		}
		msg, err := decodeResponsesBody(body)
		if err == nil && msg.Text != "" && onText != nil {
			onText(msg.Text)
		}
		return msg, err
	}

	var text strings.Builder
	var completed *responsesBody
	var items []responsesOutputItem
	err = readSSE(res.Body, func(data string) error {
		if data == "[DONE]" {
			return nil
		}
		var ev struct {
			Type     string              `json:"type"`
			Delta    string              `json:"delta"`
			Item     responsesOutputItem `json:"item"`
			Response *responsesBody      `json:"response"`
		}
		if err := json.Unmarshal([]byte(data), &ev); err != nil {
			return errors.New("agent: invalid provider stream")
		}
		switch ev.Type {
		case "response.output_text.delta":
			if ev.Delta != "" {
				text.WriteString(ev.Delta)
				if onText != nil {
					onText(ev.Delta)
				}
			}
		case "response.output_item.done":
			items = append(items, ev.Item)
		case "response.completed", "response.incomplete":
			if ev.Response != nil {
				completed = ev.Response
			}
		case "response.failed", "error":
			return errors.New("agent: provider response failed")
		}
		return nil
	})
	if err != nil {
		return Message{}, err
	}
	if completed != nil {
		msg, err := decodeResponsesBody(*completed)
		if err != nil {
			return Message{}, err
		}
		if msg.Text == "" && text.Len() > 0 {
			msg.Text = text.String()
		}
		return msg, nil
	}
	if len(items) == 0 && text.Len() == 0 {
		return Message{}, errors.New("agent: empty provider stream")
	}
	return decodeResponsesBody(responsesBody{Status: "completed", Output: items})
}
