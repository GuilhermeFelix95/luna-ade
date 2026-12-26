package services

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"luna/internal/drivers"
)

const extPluginProgram = `package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
)

func main() {
	lines := bufio.NewScanner(os.Stdin)
	for lines.Scan() {
		var r struct {
			ID     int
			Method string
			Params json.RawMessage
		}
		if json.Unmarshal(lines.Bytes(), &r) != nil {
			continue
		}
		switch r.Method {
		case "prompt.hook":
			var p struct {
				Stage string
				Text  string
			}
			_ = json.Unmarshal(r.Params, &p)
			out, _ := json.Marshal(map[string]string{"text": p.Text + " [" + p.Stage + "]"})
			fmt.Printf("{\"id\":%d,\"result\":%s}\n", r.ID, out)
		case "tool.call":
			var p struct {
				Name      string
				Arguments struct {
					Value string
				}
			}
			_ = json.Unmarshal(r.Params, &p)
			out, _ := json.Marshal(map[string]string{"tool": p.Name, "echo": p.Arguments.Value})
			fmt.Printf("{\"id\":%d,\"result\":%s}\n", r.ID, out)
		case "driver.open":
			fmt.Printf("{\"id\":%d,\"result\":{\"ref\":\"ext-ref\",\"canResume\":true}}\n", r.ID)
		case "driver.prompt":
			var p struct {
				ConversationID string
				Text           string
			}
			_ = json.Unmarshal(r.Params, &p)
			ev1, _ := json.Marshal(map[string]any{"event": "driver.event", "data": map[string]any{"conversationId": p.ConversationID, "kind": "text", "text": "eco:" + p.Text}})
			ev2, _ := json.Marshal(map[string]any{"event": "driver.event", "data": map[string]any{"conversationId": p.ConversationID, "kind": "turn_end"}})
			fmt.Println(string(ev1))
			fmt.Println(string(ev2))
			if r.ID != 0 {
				fmt.Printf("{\"id\":%d,\"result\":null}\n", r.ID)
			}
		case "driver.options":
			fmt.Printf("{\"id\":%d,\"result\":{\"model\":\"default\",\"models\":[{\"id\":\"default\",\"label\":\"Default\"},{\"id\":\"fast\",\"label\":\"Fast\"}]}}\n", r.ID)
		case "driver.commands":
			fmt.Printf("{\"id\":%d,\"result\":[{\"name\":\"ping\",\"description\":\"Ping\"}]}\n", r.ID)
		case "driver.set_option":
			fmt.Printf("{\"id\":%d,\"result\":null}\n", r.ID)
		case "driver.stop", "driver.cancel", "driver.respond":
			fmt.Printf("{\"id\":%d,\"result\":null}\n", r.ID)
		default:
			fmt.Printf("{\"id\":%d,\"error\":\"desconhecido\"}\n", r.ID)
		}
	}
}
`

func TestPluginHooksToolsAndDriverOverNDJSON(t *testing.T) {
	plugins, write := testPlugins(t)
	write("sem-go/plugin.json", `{"hooks":["prompt"]}`)
	list, err := plugins.List()
	var semGo Plugin
	for _, item := range list {
		if item.ID == "sem-go" {
			semGo = item
		}
	}
	if err != nil || !strings.Contains(semGo.Error, "programa em go") {
		t.Fatalf("expected missing go error, got %+v %v", list, err)
	}

	write("ext/plugin.json", `{"go":"backend","hooks":["prompt"],"tools":[{"name":"echo_tool","description":"Eco"}],"drivers":[{"id":"ext-agent","name":"Ext","mode":"acp"}]}`)
	write("ext/backend/go.mod", "module ext\n\ngo 1.22\n")
	write("ext/backend/main.go", extPluginProgram)
	if err := plugins.SetEnabled("ext", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("ext"); err != nil {
		t.Fatal(err)
	}

	got := plugins.RunPromptHooks(context.Background(), "system", "s1", "claude-acp", "base")
	if got != "base [system]" {
		t.Fatalf("prompt hook: got %q", got)
	}

	tools := plugins.Tools()
	if len(tools) != 1 || tools[0].Tool.Name != "echo_tool" {
		t.Fatalf("tools: %+v", tools)
	}
	res, err := plugins.CallTool("ext", "echo_tool", json.RawMessage(`{"value":"oi"}`), "s1")
	if err != nil || !strings.Contains(string(res), `"echo":"oi"`) {
		t.Fatalf("tool call: %s %v", res, err)
	}
	agentTools := plugins.AgentTools("s1")
	if len(agentTools) != 1 || agentTools[0].Name != "plugin__ext__echo_tool" || !agentTools[0].RequiresApproval {
		t.Fatalf("agent tools: %+v", agentTools)
	}
	if out, err := agentTools[0].Run(context.Background(), json.RawMessage(`{"value":"nativo"}`)); err != nil || !strings.Contains(out, `"echo":"nativo"`) {
		t.Fatalf("agent tool run: %q %v", out, err)
	}
	mcpURL := plugins.MCPURL("s1")
	if mcpURL == "" {
		t.Fatal("expected non-empty MCPURL when plugin tools are loaded")
	}
	for _, body := range []string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"plugin__ext__echo_tool","arguments":{"value":"mcp"}}}`,
	} {
		resp, err := http.Post(mcpURL, "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatalf("mcp post %s: %v", body, err)
		}
		rawResp, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("mcp status %d: %s", resp.StatusCode, rawResp)
		}
		if strings.Contains(body, "tools/list") && !strings.Contains(string(rawResp), "plugin__ext__echo_tool") {
			t.Fatalf("mcp tools/list missing tool: %s", rawResp)
		}
		if strings.Contains(body, "tools/call") && !strings.Contains(string(rawResp), `\"echo\":\"mcp\"`) {
			t.Fatalf("mcp tools/call unexpected response: %s", rawResp)
		}
	}

	infos := plugins.DriverInfos()
	if len(infos) != 1 || infos[0].ID != "ext-agent" || infos[0].Name != "Ext" || infos[0].PluginID != "ext" {
		t.Fatalf("driver infos: %+v", infos)
	}
	drv := plugins.ChatDriver("ext-agent")
	if drv == nil {
		t.Fatal("expected external driver")
	}
	conv, err := drv.Open(context.Background(), drivers.ConversationConfig{SessionID: "s1", Dir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conv.Stop() }()
	if conv.Ref() != "ext-ref" || !conv.CanResume() {
		t.Fatalf("unexpected ref/resume: %q %v", conv.Ref(), conv.CanResume())
	}
	if opts := conv.Options(); opts.Model != "default" || len(opts.Models) != 2 {
		t.Fatalf("unexpected driver options: %+v", opts)
	}
	if cmds := conv.Commands(context.Background()); len(cmds) != 1 || cmds[0].Name != "ping" {
		t.Fatalf("unexpected driver commands: %+v", cmds)
	}
	if err := conv.SetOption(context.Background(), "model", "fast"); err != nil {
		t.Fatalf("driver set_option: %v", err)
	}
	conv.Prompt("ola", nil)
	var sawText, sawEnd bool
	deadline := time.After(3 * time.Second)
	for !(sawText && sawEnd) {
		select {
		case ev := <-conv.Events():
			switch e := ev.(type) {
			case drivers.Text:
				if e.Text == "eco:ola" {
					sawText = true
				}
			case drivers.TurnEnd:
				if e.Err != nil {
					t.Fatal(e.Err)
				}
				sawEnd = true
			}
		case <-deadline:
			t.Fatalf("timeout waiting for driver events (text=%v end=%v)", sawText, sawEnd)
		}
	}

	// Duplicate driver IDs across plugins must be rejected at Load.
	write("ext2/plugin.json", `{"go":"backend","drivers":[{"id":"ext-agent","name":"Dup","mode":"acp"}]}`)
	write("ext2/backend/go.mod", "module ext2\n\ngo 1.22\n")
	write("ext2/backend/main.go", extPluginProgram)
	if err := plugins.SetEnabled("ext2", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("ext2"); err == nil || !strings.Contains(err.Error(), "duplicado") {
		t.Fatalf("expected duplicate driver error, got %v", err)
	}

	// Internal duplicate tool names in the same plugin must be rejected.
	write("dup-tool/plugin.json", `{"go":"backend","tools":[{"name":"a","description":"1"},{"name":"a","description":"2"}]}`)
	write("dup-tool/backend/go.mod", "module duptool\n\ngo 1.22\n")
	if list, err := plugins.List(); err != nil {
		t.Fatal(err)
	} else {
		var foundErr string
		for _, item := range list {
			if item.ID == "dup-tool" {
				foundErr = item.Error
			}
		}
		if !strings.Contains(foundErr, "duplicada") {
			t.Fatalf("expected internal duplicate tool error, got %q", foundErr)
		}
	}

	// Reserved built-in or terminal-suffixed driver IDs must be rejected.
	write("bad-drv/plugin.json", `{"go":"backend","drivers":[{"id":"claude-acp","name":"Fake","mode":"acp"}]}`)
	write("bad-drv/backend/go.mod", "module baddrv\n\ngo 1.22\n")
	write("bad-term/plugin.json", `{"go":"backend","drivers":[{"id":"meu-terminal","name":"Fake","mode":"acp"}]}`)
	write("bad-term/backend/go.mod", "module badterm\n\ngo 1.22\n")
	if list, err := plugins.List(); err != nil {
		t.Fatal(err)
	} else {
		for _, badID := range []string{"bad-drv", "bad-term"} {
			var foundErr string
			for _, item := range list {
				if item.ID == badID {
					foundErr = item.Error
				}
			}
			if !strings.Contains(foundErr, "reservado") {
				t.Fatalf("%s: expected reserved driver error, got %q", badID, foundErr)
			}
		}
	}
}

func TestDriverSubFloodAndConcurrentCloseNeverPanics(t *testing.T) {
	sub := newDriverSub("p1")
	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := range 500 {
			sub.push(drivers.Text{Text: string(rune('a' + (i % 26)))})
		}
	}()
	// Close concurrently without draining sub.events to verify no panic or deadlock.
	time.Sleep(time.Millisecond)
	sub.close()
	<-done
	select {
	case _, ok := <-sub.events:
		for ok {
			_, ok = <-sub.events
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for driverSub.events to close")
	}
}

func TestCallToolContextCancelsImmediately(t *testing.T) {
	plugins, write := testPlugins(t)
	write("lento/plugin.json", `{"go":"backend","tools":[{"name":"hang","description":"Trava"}]}`)
	write("lento/backend/go.mod", "module lento\n\ngo 1.22\n")
	write("lento/backend/main.go", `package main
import (
	"os"
	"time"
)
func main() { _, _ = os.Stdin.Read(make([]byte, 1024)); time.Sleep(time.Minute) }
`)
	if err := plugins.SetEnabled("lento", true); err != nil {
		t.Fatal(err)
	}
	if _, err := plugins.Load("lento"); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	start := time.Now()
	_, err := plugins.CallToolContext(ctx, "lento", "hang", json.RawMessage(`{}`), "s1")
	if err != context.DeadlineExceeded {
		t.Fatalf("expected DeadlineExceeded, got %v", err)
	}
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Fatalf("cancellation was too slow: %v", elapsed)
	}
}
