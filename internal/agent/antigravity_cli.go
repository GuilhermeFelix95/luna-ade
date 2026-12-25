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

// AntigravityCLIProvider runs single non-interactive turns through the
// Antigravity CLI (-p --output-format stream-json) so Luna keeps conversation
// state. Marked experimental because agy has no local relay or per-run flag to
// disable plugins/native tools.
type AntigravityCLIProvider struct {
	Binary string // defaults to "agy" resolved via PATH
	Model  string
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

func formatAntigravityPrompt(messages []Message) string {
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

func parseAntigravityStream(r io.Reader, onText func(string)) (Message, error) {
	scanner := bufio.NewScanner(io.LimitReader(r, 16<<20))
	scanner.Buffer(make([]byte, 4096), 4<<20)
	var text strings.Builder
	var resultText string
	var usage *Usage
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var ev struct {
			Type    string `json:"type"`
			Delta   string `json:"delta"`
			Text    string `json:"text"`
			Result  string `json:"result"`
			Error   string `json:"error"`
			Message string `json:"message"`
			Usage   *struct {
				Input  int64 `json:"input_tokens"`
				Output int64 `json:"output_tokens"`
				Cached int64 `json:"cached_tokens"`
			} `json:"usage"`
		}
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			continue
		}
		if ev.Type == "error" || ev.Error != "" {
			return Message{}, errors.New("agent: erro retornado pela ponte Antigravity")
		}
		if ev.Usage != nil {
			usage = &Usage{
				InputTokens:  ev.Usage.Input,
				OutputTokens: ev.Usage.Output,
				CachedTokens: ev.Usage.Cached,
			}
		}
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
		if ev.Type == "result" && ev.Result != "" {
			resultText = ev.Result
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
	prompt := formatAntigravityPrompt(messages)
	args := []string{"-p", prompt, "--output-format", "stream-json"}
	if strings.TrimSpace(p.Model) != "" {
		args = append(args, "--model", strings.TrimSpace(p.Model))
	}
	cmd := exec.CommandContext(ctx, bin, args...)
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
	msg, parseErr := parseAntigravityStream(stdout, onText)
	waitErr := cmd.Wait()
	if parseErr != nil {
		if ctx.Err() != nil {
			return Message{}, ctx.Err()
		}
		return Message{}, parseErr
	}
	if waitErr != nil && ctx.Err() != nil {
		return Message{}, ctx.Err()
	}
	return msg, nil
}
