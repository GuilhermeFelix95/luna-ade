package agent

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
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
func TestCommandToolWithTimeout(t *testing.T) {
	tool := CommandToolWithTimeout(t.TempDir(), 50*time.Millisecond)
	if _, err := tool.Run(context.Background(), json.RawMessage(`{"command":"sleep 5"}`)); err == nil {
		t.Fatal("expected the command to be cut at the limit")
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
