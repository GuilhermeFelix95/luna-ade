package agent

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
)

const claudeUpstreamDefault = "https://api.anthropic.com"

var claudeBlockedEnv = map[string]bool{
	"ANTHROPIC_API_KEY":       true,
	"ANTHROPIC_AUTH_TOKEN":    true,
	"CLAUDE_CODE_OAUTH_TOKEN": true,
}

// ClaudeCLIEfforts lists the reasoning effort levels accepted by claude --effort.
var ClaudeCLIEfforts = []string{"low", "medium", "high", "xhigh", "max"}

// ClaudeCLIModels returns the standard Claude CLI aliases plus any custom default model.
func ClaudeCLIModels(defaultModel string) []ModelInfo {
	aliases := []string{"sonnet", "opus", "haiku", "fable"}
	out := make([]ModelInfo, 0, len(aliases)+1)
	seen := map[string]bool{}
	if m := strings.TrimSpace(defaultModel); m != "" && m != "default" {
		out = append(out, ModelInfo{ID: m, Efforts: ClaudeCLIEfforts})
		seen[m] = true
	}
	for _, id := range aliases {
		if !seen[id] {
			out = append(out, ModelInfo{ID: id, Efforts: ClaudeCLIEfforts})
			seen[id] = true
		}
	}
	return out
}

// ClaudeCLIProvider routes single model turns through the official Claude Code
// CLI in print mode (-p) using a loopback relay so Luna keeps full control of
// history, tool execution, approvals, and compaction. It never reads or stores
// CLI credential files.
type ClaudeCLIProvider struct {
	Binary    string // defaults to "claude" resolved via PATH
	Model     string
	Effort    string
	MaxTokens int
	Window    int
	Upstream  string // defaults to https://api.anthropic.com
	Client    *http.Client
}

// Tune sets reasoning effort, max output tokens, and window for the next Claude CLI turn.
func (p *ClaudeCLIProvider) Tune(effort string, maxOutput, window int) {
	p.Effort = strings.TrimSpace(effort)
	if maxOutput > 0 {
		p.MaxTokens = min(maxOutput, maxOutputTokens)
	}
	p.Window = window
}

func (p *ClaudeCLIProvider) resolveBinary() (string, error) {
	bin := strings.TrimSpace(p.Binary)
	if bin == "" {
		bin = "claude"
	}
	path, err := findCLIBinary(bin)
	if err != nil {
		return "", errors.New("agent: CLI do Claude Code (claude) não encontrada no PATH nem em ~/.local/bin; instale e execute 'claude auth login'")
	}
	return path, nil
}

func filteredClaudeEnv(base []string, relayURL string) []string {
	env := make([]string, 0, len(base)+1)
	for _, entry := range base {
		name, _, _ := strings.Cut(entry, "=")
		if claudeBlockedEnv[name] || name == "ANTHROPIC_BASE_URL" {
			continue
		}
		env = append(env, entry)
	}
	return append(env, "ANTHROPIC_BASE_URL="+relayURL)
}

func (p *ClaudeCLIProvider) upstreamBase() string {
	u := strings.TrimRight(strings.TrimSpace(p.Upstream), "/")
	if u == "" {
		return claudeUpstreamDefault
	}
	return u
}

type relayCapture struct {
	mu        sync.Mutex
	msg       Message
	hasMsg    bool
	err       error
	forwarded atomic.Bool
}

func (c *relayCapture) set(msg Message, err error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.hasMsg {
		c.msg = msg
		c.err = err
		c.hasMsg = true
	}
}

func (c *relayCapture) get() (Message, bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.msg, c.hasMsg, c.err
}

func decodeAnthropicPayload(body []byte, onText func(string)) (Message, error) {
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
	if err := json.Unmarshal(body, &response); err != nil {
		return Message{}, errors.New("agent: resposta inválida da ponte Claude Code")
	}
	if response.StopReason != "" && response.StopReason != "end_turn" && response.StopReason != "stop_sequence" && response.StopReason != "tool_use" {
		return Message{}, stopError(response.StopReason)
	}
	out := Message{Role: "assistant"}
	if u := response.Usage; u != nil && u.Input != nil && u.Output != nil {
		out.Usage = &Usage{
			InputTokens:  *u.Input + u.CacheRead + u.CacheCreate,
			OutputTokens: *u.Output,
			CachedTokens: u.CacheRead,
		}
	}
	var blocks []anthropicBlock
	if err := json.Unmarshal(response.Content, &blocks); err != nil {
		return Message{}, errors.New("agent: conteúdo inválido da ponte Claude Code")
	}
	out.ProviderData = append(json.RawMessage(nil), response.Content...)
	var text strings.Builder
	for _, b := range blocks {
		switch b.Type {
		case "text":
			text.WriteString(b.Text)
			if onText != nil && b.Text != "" {
				onText(b.Text)
			}
		case "tool_use":
			args := b.Input
			if len(args) == 0 {
				args = json.RawMessage(`{}`)
			}
			out.Calls = append(out.Calls, Call{ID: b.ID, Name: b.Name, Arguments: args})
		}
	}
	out.Text = text.String()
	return out, nil
}

func (p *ClaudeCLIProvider) buildAnthropicRequest(messages []Message, tools []Tool) (system []string, apiMsgs []anthropicMessage, apiTools []anthropicTool, err error) {
	for _, m := range messages {
		switch m.Role {
		case "system":
			system = append(system, m.Text)
		case "user":
			blocks := make([]anthropicBlock, 0, len(m.Images)+1)
			for _, img := range m.Images {
				blocks = append(blocks, anthropicBlock{
					Type:   "image",
					Source: &anthropicImage{Type: "base64", MediaType: img.Mime, Data: base64.StdEncoding.EncodeToString(img.Data)},
				})
			}
			if m.Text != "" || len(blocks) == 0 {
				blocks = append(blocks, anthropicBlock{Type: "text", Text: m.Text})
			}
			apiMsgs = append(apiMsgs, anthropicMessage{Role: "user", Content: blocks})
		case "assistant":
			if len(m.ProviderData) > 0 && json.Valid(m.ProviderData) {
				apiMsgs = append(apiMsgs, anthropicMessage{Role: "assistant", RawContent: m.ProviderData})
				continue
			}
			blocks := []anthropicBlock{}
			if m.Text != "" {
				blocks = append(blocks, anthropicBlock{Type: "text", Text: m.Text})
			}
			for _, c := range m.Calls {
				args := c.Arguments
				if len(args) == 0 {
					args = json.RawMessage(`{}`)
				}
				blocks = append(blocks, anthropicBlock{Type: "tool_use", ID: c.ID, Name: c.Name, Input: args})
			}
			apiMsgs = append(apiMsgs, anthropicMessage{Role: "assistant", Content: blocks})
		case "tool":
			if m.CallID == "" {
				return nil, nil, nil, errors.New("agent: tool result ID required")
			}
			blk := anthropicBlock{Type: "tool_result", ToolUseID: m.CallID, Content: m.Text}
			if len(apiMsgs) > 0 && apiMsgs[len(apiMsgs)-1].Role == "user" {
				last := &apiMsgs[len(apiMsgs)-1]
				last.Content = append(last.Content, blk)
			} else {
				apiMsgs = append(apiMsgs, anthropicMessage{Role: "user", Content: []anthropicBlock{blk}})
			}
		default:
			return nil, nil, nil, errors.New("agent: unsupported message role")
		}
	}
	for _, t := range tools {
		if !json.Valid(t.Schema) {
			return nil, nil, nil, errors.New("agent: invalid tool schema")
		}
		apiTools = append(apiTools, anthropicTool{Name: t.Name, Description: t.Description, InputSchema: t.Schema})
	}
	return system, apiMsgs, apiTools, nil
}

// Complete executes one turn through Claude Code (-p) using a loopback relay.
func (p *ClaudeCLIProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	return p.Stream(ctx, messages, tools, nil)
}

// Stream executes one turn through Claude Code (-p) and emits answer text via onText.
func (p *ClaudeCLIProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	bin, err := p.resolveBinary()
	if err != nil {
		return Message{}, err
	}
	system, apiMsgs, apiTools, err := p.buildAnthropicRequest(messages, tools)
	if err != nil {
		return Message{}, err
	}

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return Message{}, fmt.Errorf("agent: falha ao abrir relay local: %w", err)
	}
	defer listener.Close()

	capture := &relayCapture{}
	upstream := p.upstreamBase()
	httpClient := &http.Client{Timeout: requestTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if p.Client != nil {
		cp := *p.Client
		cp.CheckRedirect = httpClient.CheckRedirect
		httpClient = &cp
	}
	maxOut := p.MaxTokens
	if maxOut <= 0 {
		maxOut = 8192
	}
	maxOut = fit(maxOut, p.Window, messages)

	srv := &http.Server{
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasSuffix(r.URL.Path, "/messages") {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			// Forward strictly one model call per Luna turn so the CLI cannot run its own loop.
			if !capture.forwarded.CompareAndSwap(false, true) {
				w.WriteHeader(http.StatusConflict)
				_, _ = w.Write([]byte(`{"type":"error","error":{"type":"conflict","message":"single turn limit reached"}}`))
				return
			}
			model := strings.TrimSpace(p.Model)
			if model == "default" {
				model = ""
			}
			reqBody := struct {
				Model     string             `json:"model"`
				MaxTokens int                `json:"max_tokens"`
				System    string             `json:"system,omitempty"`
				Messages  []anthropicMessage `json:"messages"`
				Tools     []anthropicTool    `json:"tools,omitempty"`
			}{
				Model:     model,
				MaxTokens: maxOut,
				System:    strings.Join(system, "\n\n"),
				Messages:  apiMsgs,
				Tools:     apiTools,
			}
			if reqBody.Model == "" {
				var incoming struct {
					Model string `json:"model"`
				}
				rawIn, _ := io.ReadAll(io.LimitReader(r.Body, 4<<20))
				_ = json.Unmarshal(rawIn, &incoming)
				reqBody.Model = incoming.Model
			}
			payload, err := json.Marshal(reqBody)
			if err != nil {
				capture.set(Message{}, err)
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			upReq, err := http.NewRequestWithContext(ctx, http.MethodPost, upstream+"/v1/messages", bytes.NewReader(payload))
			if err != nil {
				capture.set(Message{}, err)
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			upReq.Header.Set("Content-Type", "application/json")
			for _, h := range []string{"Authorization", "x-api-key", "anthropic-version", "anthropic-beta"} {
				if v := r.Header.Get(h); v != "" {
					upReq.Header.Set(h, v)
				}
			}
			if upReq.Header.Get("anthropic-version") == "" {
				upReq.Header.Set("anthropic-version", "2023-06-01")
			}
			upRes, err := httpClient.Do(upReq)
			if err != nil {
				capture.set(Message{}, fmt.Errorf("agent: falha na ponte Claude Code: %w", err))
				w.WriteHeader(http.StatusBadGateway)
				return
			}
			defer upRes.Body.Close()
			respBody, err := io.ReadAll(io.LimitReader(upRes.Body, 8<<20))
			if err != nil {
				capture.set(Message{}, err)
				w.WriteHeader(http.StatusBadGateway)
				return
			}
			if upRes.StatusCode < 200 || upRes.StatusCode >= 300 {
				upRes.Body = io.NopCloser(bytes.NewReader(respBody))
				capture.set(Message{}, refusal(upRes))
				w.WriteHeader(upRes.StatusCode)
				_, _ = w.Write(respBody)
				return
			}
			msg, err := decodeAnthropicPayload(respBody, onText)
			capture.set(msg, err)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(respBody)
		}),
	}
	go func() { _ = srv.Serve(listener) }()
	defer func() { _ = srv.Close() }()

	relayURL := "http://" + listener.Addr().String()
	args := []string{
		"-p", "luna-turn",
		"--output-format", "stream-json",
		"--verbose",
		"--max-turns", "1",
		"--tools", "",
	}
	if m := strings.TrimSpace(p.Model); m != "" && m != "default" {
		args = append(args, "--model", m)
	}
	if e := strings.TrimSpace(p.Effort); e != "" && e != "default" {
		args = append(args, "--effort", e)
	}
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Env = filteredClaudeEnv(os.Environ(), relayURL)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	_ = cmd.Run()

	if msg, ok, err := capture.get(); ok {
		return msg, err
	}
	if err := ctx.Err(); err != nil {
		return Message{}, err
	}
	return Message{}, errors.New("agent: a ponte Claude Code não enviou nenhuma requisição ao relay local")
}
