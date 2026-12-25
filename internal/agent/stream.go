package agent

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"sort"
	"strings"
)

// StreamingProvider emits answer text as it arrives and returns the complete
// response only after the provider has ended the turn successfully.
type StreamingProvider interface {
	Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error)
}

// streamTransport switches a provider's request to SSE and translates a fully
// received stream to its normal response representation for existing decoders.
type streamTransport struct {
	base      http.RoundTripper
	transform func(*http.Request) error
	decode    func(io.Reader) ([]byte, error)
}

func (t *streamTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	copyReq := req.Clone(req.Context())
	if err := t.transform(copyReq); err != nil {
		return nil, err
	}
	res, err := t.base.RoundTrip(copyReq)
	if err != nil {
		return nil, err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 || !strings.HasPrefix(strings.ToLower(res.Header.Get("Content-Type")), "text/event-stream") {
		return res, nil
	}
	body, err := t.decode(res.Body)
	_ = res.Body.Close()
	if err != nil {
		return nil, err
	}
	res.Body = io.NopCloser(bytes.NewReader(body))
	res.ContentLength = int64(len(body))
	res.Header.Set("Content-Type", "application/json")
	return res, nil
}
func streamJSON(req *http.Request, usage bool) error {
	if req.Body == nil {
		return errors.New("agent: missing request body")
	}
	raw, err := io.ReadAll(io.LimitReader(req.Body, 128<<20))
	_ = req.Body.Close()
	if err != nil {
		return err
	}
	var data map[string]any
	if err = json.Unmarshal(raw, &data); err != nil {
		return errors.New("agent: invalid provider request")
	}
	data["stream"] = true
	if usage {
		data["stream_options"] = map[string]bool{"include_usage": true}
	}
	raw, err = json.Marshal(data)
	if err != nil {
		return err
	}
	req.Body = io.NopCloser(bytes.NewReader(raw))
	req.ContentLength = int64(len(raw))
	return nil
}
func readSSE(reader io.Reader, handle func(string) error) error {
	scanner := bufio.NewScanner(io.LimitReader(reader, (16<<20)+1))
	scanner.Buffer(make([]byte, 4096), 8<<20)
	var lines []string
	total := 0
	flush := func() error {
		if len(lines) == 0 {
			return nil
		}
		data := strings.Join(lines, "\n")
		lines = nil
		return handle(data)
	}
	for scanner.Scan() {
		line := scanner.Text()
		total += len(line) + 1
		if total > 16<<20 {
			return errors.New("agent: provider stream exceeds size limit")
		}
		if line == "" {
			if err := flush(); err != nil {
				return err
			}
			continue
		}
		if strings.HasPrefix(line, "data:") {
			value := strings.TrimPrefix(line, "data:")
			value = strings.TrimPrefix(value, " ")
			lines = append(lines, value)
		}
	}
	if err := scanner.Err(); err != nil {
		if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
			return err
		}
		return errors.New("agent: invalid provider stream")
	}
	return flush()
}
func decodeOpenAIStream(reader io.Reader, onText func(string)) ([]byte, error) {
	type streamCall struct {
		call openAICall
		args strings.Builder
	}
	var text, reasoning strings.Builder
	calls := map[int]*streamCall{} // by index, then by id
	var all []*streamCall
	var usage json.RawMessage
	reason := ""
	err := readSSE(reader, func(data string) error {
		if data == "[DONE]" {
			return nil
		}
		var chunk struct {
			Error   json.RawMessage `json:"error"`
			Usage   json.RawMessage `json:"usage"`
			Choices []struct {
				Index        int     `json:"index"`
				FinishReason *string `json:"finish_reason"`
				Delta        struct {
					Content   *string `json:"content"`
					Reasoning string  `json:"reasoning_content"`
					ToolCalls []struct {
						Index    int    `json:"index"`
						ID       string `json:"id"`
						Type     string `json:"type"`
						Function struct {
							Name      string `json:"name"`
							Arguments string `json:"arguments"`
						} `json:"function"`
					} `json:"tool_calls"`
				} `json:"delta"`
			} `json:"choices"`
		}
		if err := json.Unmarshal([]byte(data), &chunk); err != nil {
			return errors.New("agent: invalid provider stream")
		}
		if len(chunk.Error) > 0 && string(chunk.Error) != "null" {
			return errors.New("agent: provider stream failed")
		}
		if len(chunk.Usage) > 0 && string(chunk.Usage) != "null" {
			usage = append(json.RawMessage(nil), chunk.Usage...)
		}
		for _, choice := range chunk.Choices {
			if choice.Index != 0 {
				continue
			}
			if choice.FinishReason != nil {
				reason = *choice.FinishReason
			}
			reasoning.WriteString(choice.Delta.Reasoning)
			if choice.Delta.Content != nil {
				text.WriteString(*choice.Delta.Content)
				if onText != nil {
					onText(*choice.Delta.Content)
				}
			}
			for _, delta := range choice.Delta.ToolCalls {
				sc := calls[delta.Index]
				// Some servers number every call 0: a new id is a new call.
				if sc == nil || (delta.ID != "" && sc.call.ID != "" && delta.ID != sc.call.ID) {
					sc = &streamCall{}
					calls[delta.Index] = sc
					all = append(all, sc)
				}
				// Id, type and name come once; some servers repeat them.
				sc.call.ID = cmp.Or(sc.call.ID, delta.ID)
				sc.call.Type = cmp.Or(sc.call.Type, delta.Type)
				if delta.Function.Name != sc.call.Function.Name {
					sc.call.Function.Name += delta.Function.Name
				}
				sc.args.WriteString(delta.Function.Arguments)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if reason != "stop" && reason != "tool_calls" {
		return nil, stopError(reason)
	}
	merged := make([]openAICall, 0, len(all))
	for _, sc := range all {
		sc.call.Function.Arguments = sc.args.String()
		merged = append(merged, sc.call)
	}
	content, _ := json.Marshal(text.String())
	if text.Len() == 0 && len(merged) > 0 {
		content = []byte("null")
	}
	result := struct {
		Choices []struct {
			Message      openAIMessage `json:"message"`
			FinishReason string        `json:"finish_reason"`
		} `json:"choices"`
		Usage json.RawMessage `json:"usage,omitempty"`
	}{Usage: usage}
	result.Choices = append(result.Choices, struct {
		Message      openAIMessage `json:"message"`
		FinishReason string        `json:"finish_reason"`
	}{openAIMessage{Role: "assistant", Content: content, ToolCalls: merged, ReasoningContent: reasoning.String()}, reason})
	return json.Marshal(result)
}

type anthropicStreamBlock struct {
	fields                           map[string]json.RawMessage
	text, thinking, signature, input strings.Builder
}

func decodeAnthropicStream(reader io.Reader, onText func(string)) ([]byte, error) {
	blocks := map[int]*anthropicStreamBlock{}
	usage := map[string]json.RawMessage{}
	reason := ""
	ended := false
	err := readSSE(reader, func(data string) error {
		var event struct {
			Type         string          `json:"type"`
			Index        int             `json:"index"`
			ContentBlock json.RawMessage `json:"content_block"`
			Message      struct {
				Usage map[string]json.RawMessage `json:"usage"`
			} `json:"message"`
			Usage map[string]json.RawMessage `json:"usage"`
			Delta struct {
				Type        string `json:"type"`
				Text        string `json:"text"`
				Thinking    string `json:"thinking"`
				Signature   string `json:"signature"`
				PartialJSON string `json:"partial_json"`
				StopReason  string `json:"stop_reason"`
			} `json:"delta"`
		}
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			return errors.New("agent: invalid provider stream")
		}
		switch event.Type {
		case "error":
			return errors.New("agent: provider stream failed")
		case "message_start":
			for k, v := range event.Message.Usage {
				usage[k] = v
			}
		case "content_block_start":
			if event.Index < 0 || event.Index > 1024 || blocks[event.Index] != nil {
				return errors.New("agent: invalid provider block")
			}
			b := &anthropicStreamBlock{}
			if err := json.Unmarshal(event.ContentBlock, &b.fields); err != nil || b.fields == nil {
				return errors.New("agent: invalid provider block")
			}
			var initial string
			_ = json.Unmarshal(b.fields["text"], &initial)
			b.text.WriteString(initial)
			if initial != "" && onText != nil {
				onText(initial)
			}
			blocks[event.Index] = b
		case "content_block_delta":
			b := blocks[event.Index]
			if b == nil {
				return errors.New("agent: unexpected provider delta")
			}
			switch event.Delta.Type {
			case "text_delta":
				b.text.WriteString(event.Delta.Text)
				if onText != nil && event.Delta.Text != "" {
					onText(event.Delta.Text)
				}
			case "thinking_delta":
				b.thinking.WriteString(event.Delta.Thinking)
			case "signature_delta":
				b.signature.WriteString(event.Delta.Signature)
			case "input_json_delta":
				b.input.WriteString(event.Delta.PartialJSON)
			}
		case "message_delta":
			if event.Delta.StopReason != "" {
				reason = event.Delta.StopReason
			}
			for k, v := range event.Usage {
				usage[k] = v
			}
		case "message_stop":
			ended = true
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if !ended {
		return nil, ErrDropped
	}
	if reason != "end_turn" && reason != "stop_sequence" && reason != "tool_use" {
		return nil, stopError(reason)
	}
	indices := make([]int, 0, len(blocks))
	for i := range blocks {
		indices = append(indices, i)
	}
	sort.Ints(indices)
	content := make([]map[string]json.RawMessage, 0, len(indices))
	for _, i := range indices {
		b := blocks[i]
		var typ string
		_ = json.Unmarshal(b.fields["type"], &typ)
		switch typ {
		case "text":
			b.fields["text"], _ = json.Marshal(b.text.String())
		case "thinking":
			if b.thinking.Len() > 0 {
				b.fields["thinking"], _ = json.Marshal(b.thinking.String())
			}
			if b.signature.Len() > 0 {
				b.fields["signature"], _ = json.Marshal(b.signature.String())
			}
		case "tool_use":
			if b.input.Len() > 0 {
				raw := json.RawMessage(b.input.String())
				if !json.Valid(raw) {
					return nil, &badCall{"os argumentos da ferramenta não são JSON válido"}
				}
				b.fields["input"] = raw
			}
		}
		content = append(content, b.fields)
	}
	return json.Marshal(map[string]any{"content": content, "stop_reason": reason, "usage": usage})
}

func decodeGeminiStream(reader io.Reader, onText func(string)) ([]byte, error) {
	parts := []json.RawMessage{}
	var usage json.RawMessage
	reason := ""
	err := readSSE(reader, func(data string) error {
		var chunk struct {
			Error      json.RawMessage `json:"error"`
			Usage      json.RawMessage `json:"usageMetadata"`
			Candidates []struct {
				Content struct {
					Parts []json.RawMessage `json:"parts"`
				} `json:"content"`
				FinishReason string `json:"finishReason"`
			} `json:"candidates"`
		}
		if err := json.Unmarshal([]byte(data), &chunk); err != nil {
			return errors.New("agent: invalid provider stream")
		}
		if len(chunk.Error) > 0 && string(chunk.Error) != "null" {
			return errors.New("agent: provider stream failed")
		}
		if len(chunk.Usage) > 0 && string(chunk.Usage) != "null" {
			usage = append(json.RawMessage(nil), chunk.Usage...)
		}
		if len(chunk.Candidates) == 0 {
			return nil
		}
		candidate := chunk.Candidates[0]
		if candidate.FinishReason != "" {
			reason = candidate.FinishReason
		}
		for _, raw := range candidate.Content.Parts {
			var part geminiPart
			if err := json.Unmarshal(raw, &part); err != nil {
				return errors.New("agent: invalid provider part")
			}
			if !part.Thought && part.Text != "" && onText != nil {
				onText(part.Text)
			}
			parts = append(parts, append(json.RawMessage(nil), raw...))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if reason != "STOP" {
		return nil, stopError(reason)
	}
	return json.Marshal(map[string]any{"candidates": []any{map[string]any{"finishReason": reason, "content": map[string]any{"role": "model", "parts": parts}}}, "usageMetadata": usage})
}
