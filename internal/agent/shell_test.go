package agent

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestCommandToolRequiresApprovalAndReportsOutput(t *testing.T) {
	tool := CommandTool(t.TempDir())
	if !tool.RequiresApproval {
		t.Fatal("command must require approval")
	}
	out, err := tool.Run(context.Background(), json.RawMessage(`{"command":"echo luna"}`))
	if err != nil || !strings.Contains(out, "luna") {
		t.Fatalf("out=%q err=%v", out, err)
	}
}
func TestCommandCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	tool := CommandTool(t.TempDir())
	_, err := tool.Run(ctx, json.RawMessage(`{"command":"echo luna"}`))
	if err == nil {
		t.Fatal("expected cancellation")
	}
}
