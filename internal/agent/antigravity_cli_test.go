package agent

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAntigravityCLIProviderStreamJSON(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "agy")
	script := `#!/bin/sh
echo '{"event":"init","init":{"model":"gemini-helium-low"}}'
echo '{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"Olá "}}'
echo '{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"Antigravity!","usage":{"input_tokens":12,"output_tokens":4,"cache_read_tokens":2}}}'
echo '{"event":"result","result":{"status":"SUCCESS","response":"Olá Antigravity!","usage":{"input_tokens":12,"output_tokens":4,"cache_read_tokens":2}}}'
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	var streamed strings.Builder
	p := &AntigravityCLIProvider{Binary: fake, Model: "gemini-helium-low"}
	msg, err := p.Stream(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil, func(s string) {
		streamed.WriteString(s)
	})
	if err != nil {
		t.Fatalf("Stream failed: %v", err)
	}
	if msg.Text != "Olá Antigravity!" || streamed.String() != "Olá Antigravity!" {
		t.Fatalf("unexpected text: msg=%q streamed=%q", msg.Text, streamed.String())
	}
	if msg.Usage == nil || msg.Usage.InputTokens != 12 || msg.Usage.OutputTokens != 4 || msg.Usage.CachedTokens != 2 {
		t.Fatalf("unexpected usage: %+v", msg.Usage)
	}
}

func TestAntigravityCLIProviderMissingBinary(t *testing.T) {
	p := &AntigravityCLIProvider{Binary: "/nonexistent/agy-luna-test"}
	_, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "oi"}}, nil)
	if err == nil || !strings.Contains(err.Error(), "PATH") {
		t.Fatalf("expected missing PATH error, got %v", err)
	}
}

func TestListAntigravityModels(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "agy")
	script := `#!/bin/sh
echo "Fetching available models..."
printf "gemini-4-neon-high\tGemini Neon (High)\n"
printf "claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)\n"
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	models, err := ListAntigravityModels(context.Background(), fake)
	if err != nil {
		t.Fatalf("ListAntigravityModels failed: %v", err)
	}
	if len(models) != 2 || models[0].ID != "gemini-4-neon-high" || models[1].ID != "claude-sonnet-5-5-medium" {
		t.Fatalf("unexpected models: %+v", models)
	}
	if len(models[0].Efforts) != len(AntigravityCLIEfforts) {
		t.Fatalf("expected efforts on antigravity model, got %+v", models[0].Efforts)
	}
}

func TestAntigravityCLIProviderDeniedActionsMessage(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "agy")
	script := `#!/bin/sh
echo '{"event":"result","result":{"status":"SUCCESS","response":"","denied_actions":[{"action":"command","display_name":"Bash"}]}}'
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	p := &AntigravityCLIProvider{Binary: fake, Model: "gemini-helium-low", AllowAll: false}
	_, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "run date"}}, nil)
	if err == nil || !strings.Contains(err.Error(), "Permitir tudo") {
		t.Fatalf("expected Permitir tudo error, got %v", err)
	}
}

func TestAntigravityCLIProviderConversationAndToolSteps(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "agy")
	script := `#!/bin/sh
echo '{"event":"init","conversation_id":"conv-xyz-1","init":{"model":"gemini-helium-low"}}'
echo '{"event":"step_update","step_update":{"step_index":2,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"go test"}}}}'
echo '{"event":"step_update","step_update":{"step_index":2,"state":"DONE","step_type":"tool","tool_name":"run_command"}}'
echo '{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"Feito"}}'
echo '{"event":"result","result":{"conversation_id":"conv-xyz-1","status":"SUCCESS","response":"Feito"}}'
`
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	var gotConv string
	var steps []string
	p := &AntigravityCLIProvider{
		Binary:         fake,
		Model:          "gemini-helium-low",
		ConversationID: "conv-prev",
		OnConversation: func(id string) { gotConv = id },
		OnStep: func(id, title, status, input, output string) {
			steps = append(steps, title+":"+status)
		},
	}
	msg, err := p.Complete(context.Background(), []Message{{Role: "user", Text: "teste"}}, nil)
	if err != nil {
		t.Fatalf("Complete failed: %v", err)
	}
	if msg.Text != "Feito" || gotConv != "conv-xyz-1" {
		t.Fatalf("msg=%q conv=%q", msg.Text, gotConv)
	}
	if strings.Join(steps, ",") != "run_command:running,run_command:done" {
		t.Fatalf("unexpected steps: %v", steps)
	}
}
