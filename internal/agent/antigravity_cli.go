package agent

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
)

// AntigravityCLIEfforts lists the reasoning effort levels accepted by agy --effort.
var AntigravityCLIEfforts = []string{"none", "low", "medium", "high", "xhigh", "max"}

// ListAntigravityModels runs `agy models` and returns the discovered model IDs
// with their supported effort levels.
func ListAntigravityModels(ctx context.Context, binary string) ([]ModelInfo, error) {
	bin := strings.TrimSpace(binary)
	if bin == "" {
		bin = "agy"
	}
	path, err := findCLIBinary(bin)
	if err != nil {
		return nil, errors.New("agent: CLI do Antigravity (agy) não encontrada no PATH nem em ~/.local/bin; instale e faça login no Antigravity")
	}
	cmd := exec.CommandContext(ctx, path, "models")
	cmd.Env = filteredAntigravityEnv(os.Environ())
	out, err := cmd.Output()
	if err != nil {
		return nil, errors.New("agent: não foi possível listar os modelos do Antigravity (agy models)")
	}
	var models []ModelInfo
	seen := map[string]bool{}
	for _, line := range strings.Split(string(out), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(strings.ToLower(line), "fetching") {
			continue
		}
		id, _, _ := strings.Cut(line, "\t")
		id = strings.TrimSpace(id)
		if id == "" || strings.Contains(id, " ") || seen[id] {
			continue
		}
		seen[id] = true
		models = append(models, ModelInfo{ID: id, Efforts: AntigravityCLIEfforts})
	}
	if len(models) == 0 {
		return nil, errors.New("agent: nenhum modelo retornado por agy models")
	}
	return models, nil
}

// AntigravityCLIProvider runs single non-interactive turns through the
// Antigravity CLI (-p --output-format stream-json) so Luna keeps conversation
// state. Marked experimental because agy has no local relay or per-run flag to
// disable plugins/native tools.
type AntigravityCLIProvider struct {
	Binary         string // defaults to "agy" resolved via PATH
	Model          string
	Effort         string
	Dir            string
	AllowAll       bool
	ConversationID string
	OnConversation func(string)
	OnStep         func(id, title, status, input, output string)
}

// SetSessionContext configures the session working directory and permission mode.
func (p *AntigravityCLIProvider) SetSessionContext(dir string, allowAll bool) {
	p.Dir = dir
	p.AllowAll = allowAll
}

// SetConversationHooks wires persistent conversation_id reuse and live tool-step updates.
func (p *AntigravityCLIProvider) SetConversationHooks(convID string, onConv func(string), onStep func(id, title, status, input, output string)) {
	p.ConversationID = strings.TrimSpace(convID)
	p.OnConversation = onConv
	p.OnStep = onStep
}

// Tune sets reasoning effort for the next Antigravity CLI turn.
func (p *AntigravityCLIProvider) Tune(effort string, _, _ int) {
	p.Effort = strings.TrimSpace(effort)
}

func (p *AntigravityCLIProvider) resolveBinary() (string, error) {
	bin := strings.TrimSpace(p.Binary)
	if bin == "" {
		bin = "agy"
	}
	path, err := findCLIBinary(bin)
	if err != nil {
		return "", errors.New("agent: CLI do Antigravity (agy) não encontrada no PATH nem em ~/.local/bin; instale e faça login no Antigravity")
	}
	return path, nil
}

func filteredAntigravityEnv(base []string) []string {
	env := make([]string, 0, len(base))
	for _, entry := range base {
		name, _, _ := strings.Cut(entry, "=")
		if name == "GEMINI_API_KEY" || name == "GOOGLE_API_KEY" {
			continue
		}
		env = append(env, entry)
	}
	return env
}

func formatAntigravityPrompt(messages []Message, resumed bool) string {
	if resumed {
		for i := len(messages) - 1; i >= 0; i-- {
			if messages[i].Role == "user" && strings.TrimSpace(messages[i].Text) != "" {
				return messages[i].Text
			}
		}
	}
	var parts []string
	for _, m := range messages {
		if strings.TrimSpace(m.Text) == "" {
			continue
		}
		switch m.Role {
		case "system":
			parts = append(parts, "[Sistema]\n"+m.Text)
		case "user":
			parts = append(parts, "[Usuário]\n"+m.Text)
		case "assistant":
			parts = append(parts, "[Assistente]\n"+m.Text)
		case "tool":
			parts = append(parts, "[Resultado de ferramenta]\n"+m.Text)
		}
	}
	return strings.Join(parts, "\n\n")
}

func lastNonEmptyLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(lines[i])
		if line != "" {
			if len(line) > 240 {
				return line[:240] + "…"
			}
			return line
		}
	}
	return ""
}

func parseAntigravityStream(r io.Reader, onText func(string), onConv func(string), onStep func(id, title, status, input, output string)) (Message, error) {
	scanner := bufio.NewScanner(io.LimitReader(r, 16<<20))
	scanner.Buffer(make([]byte, 4096), 4<<20)
	var text strings.Builder
	var resultText string
	var usage *Usage
	reportedConv := ""
	type agyUsage struct {
		Input     int64 `json:"input_tokens"`
		Output    int64 `json:"output_tokens"`
		Cached    int64 `json:"cached_tokens"`
		CacheRead int64 `json:"cache_read_tokens"`
	}
	takeUsage := func(u *agyUsage) {
		if u == nil {
			return
		}
		cached := u.Cached
		if cached == 0 {
			cached = u.CacheRead
		}
		usage = &Usage{
			InputTokens:  u.Input,
			OutputTokens: u.Output,
			CachedTokens: cached,
		}
	}
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var ev struct {
			Event          string    `json:"event"`
			Type           string    `json:"type"`
			ConversationID string    `json:"conversation_id"`
			Delta          string    `json:"delta"`
			Text           string    `json:"text"`
			ResultText     string    `json:"result_text"`
			Error          string    `json:"error"`
			Message        string    `json:"message"`
			Usage          *agyUsage `json:"usage"`
			StepUpdate     *struct {
				StepIndex int       `json:"step_index"`
				State     string    `json:"state"`
				StepType  string    `json:"step_type"`
				ToolName  string    `json:"tool_name"`
				TextDelta string    `json:"text_delta"`
				Usage     *agyUsage `json:"usage"`
				ToolInfo  *struct {
					Name       string          `json:"name"`
					Parameters json.RawMessage `json:"parameters"`
					Error      *struct {
						Message string `json:"message"`
					} `json:"error"`
				} `json:"tool_info"`
			} `json:"step_update"`
			ResultObj *struct {
				ConversationID string    `json:"conversation_id"`
				Status         string    `json:"status"`
				Response       string    `json:"response"`
				Error          string    `json:"error"`
				Usage          *agyUsage `json:"usage"`
				DeniedActions  []struct {
					Action      string `json:"action"`
					DisplayName string `json:"display_name"`
				} `json:"denied_actions"`
			} `json:"result"`
		}
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			continue
		}
		convID := ev.ConversationID
		if convID == "" && ev.ResultObj != nil {
			convID = ev.ResultObj.ConversationID
		}
		if convID != "" && convID != reportedConv && onConv != nil {
			reportedConv = convID
			onConv(convID)
		}
		if ev.Event == "error" || ev.Type == "error" || ev.Error != "" {
			return Message{}, errors.New("agent: erro retornado pela ponte Antigravity")
		}
		if ev.ResultObj != nil {
			takeUsage(ev.ResultObj.Usage)
			if ev.ResultObj.Status == "ERROR" || ev.ResultObj.Status == "FAILED" || ev.ResultObj.Error != "" {
				return Message{}, errors.New("agent: erro retornado pela ponte Antigravity")
			}
			if ev.ResultObj.Response != "" {
				resultText = ev.ResultObj.Response
			}
			if len(ev.ResultObj.DeniedActions) > 0 && text.Len() == 0 && resultText == "" {
				return Message{}, errors.New("agent: o modo headless do Antigravity (agy -p) negou permissão para executar ferramentas; ative \"Permitir tudo\" na sessão para permitir")
			}
			continue
		}
		if ev.StepUpdate != nil {
			takeUsage(ev.StepUpdate.Usage)
			if ev.StepUpdate.StepType == "agent_response" && ev.StepUpdate.TextDelta != "" {
				text.WriteString(ev.StepUpdate.TextDelta)
				if onText != nil {
					onText(ev.StepUpdate.TextDelta)
				}
			} else if ev.StepUpdate.StepType == "tool" && onStep != nil {
				name := ev.StepUpdate.ToolName
				input := ""
				errText := ""
				if ev.StepUpdate.ToolInfo != nil {
					if name == "" {
						name = ev.StepUpdate.ToolInfo.Name
					}
					if len(ev.StepUpdate.ToolInfo.Parameters) > 0 {
						input = string(ev.StepUpdate.ToolInfo.Parameters)
					}
					if ev.StepUpdate.ToolInfo.Error != nil {
						errText = ev.StepUpdate.ToolInfo.Error.Message
					}
				}
				status := "running"
				switch strings.ToUpper(ev.StepUpdate.State) {
				case "DONE":
					status = "done"
				case "ERROR", "FAILED":
					status = "failed"
				}
				id := fmt.Sprintf("agy-step-%d", ev.StepUpdate.StepIndex)
				if name != "" {
					onStep(id, name, status, input, errText)
				}
			}
			continue
		}
		takeUsage(ev.Usage)
		chunk := ev.Delta
		if chunk == "" && (ev.Type == "text" || ev.Type == "content_block_delta") {
			chunk = ev.Text
		}
		if chunk != "" {
			text.WriteString(chunk)
			if onText != nil {
				onText(chunk)
			}
		}
		if ev.Type == "result" && ev.ResultText != "" {
			resultText = ev.ResultText
		}
	}
	if err := scanner.Err(); err != nil {
		return Message{}, errors.New("agent: stream inválido da ponte Antigravity")
	}
	final := text.String()
	if final == "" {
		final = resultText
	}
	if final == "" {
		return Message{}, errors.New("agent: a ponte Antigravity não retornou texto")
	}
	return Message{Role: "assistant", Text: final, Usage: usage}, nil
}

// Complete runs one non-interactive prompt via agy -p --output-format stream-json.
func (p *AntigravityCLIProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	return p.Stream(ctx, messages, tools, nil)
}

// Stream runs agy -p --output-format stream-json and emits deltas via onText.
func (p *AntigravityCLIProvider) Stream(ctx context.Context, messages []Message, _ []Tool, onText func(string)) (Message, error) {
	bin, err := p.resolveBinary()
	if err != nil {
		return Message{}, err
	}
	prompt := formatAntigravityPrompt(messages, p.ConversationID != "")
	args := []string{"-p", prompt, "--output-format", "stream-json"}
	if p.ConversationID != "" {
		args = append(args, "--conversation", p.ConversationID)
	}
	if m := strings.TrimSpace(p.Model); m != "" && m != "default" {
		args = append(args, "--model", m)
	}
	if e := strings.TrimSpace(p.Effort); e != "" && e != "default" {
		args = append(args, "--effort", e)
	}
	if p.AllowAll {
		args = append(args, "--dangerously-skip-permissions")
	}
	cmd := exec.CommandContext(ctx, bin, args...)
	if strings.TrimSpace(p.Dir) != "" {
		cmd.Dir = p.Dir
	}
	cmd.Env = filteredAntigravityEnv(os.Environ())
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return Message{}, fmt.Errorf("agent: falha ao iniciar Antigravity CLI: %w", err)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return Message{}, fmt.Errorf("agent: falha ao iniciar Antigravity CLI: %w", err)
	}
	msg, parseErr := parseAntigravityStream(stdout, onText, p.OnConversation, p.OnStep)
	waitErr := cmd.Wait()
	if parseErr != nil {
		if ctx.Err() != nil {
			return Message{}, ctx.Err()
		}
		if detail := lastNonEmptyLine(stderr.String()); detail != "" && !strings.Contains(parseErr.Error(), "Permitir tudo") {
			return Message{}, fmt.Errorf("%w (%s)", parseErr, detail)
		}
		return Message{}, parseErr
	}
	if waitErr != nil && ctx.Err() != nil {
		return Message{}, ctx.Err()
	}
	return msg, nil
}
