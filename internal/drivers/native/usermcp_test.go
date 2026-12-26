package native

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"luna/internal/agent"
)

// TestMain lets the test binary act as a stdio MCP server.
func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == "mcp-helper" {
		server := mcp.NewServer(&mcp.Implementation{Name: "helper", Version: "1"}, nil)
		mcp.AddTool(server, &mcp.Tool{Name: "echo"}, func(context.Context, *mcp.CallToolRequest, struct{}) (*mcp.CallToolResult, any, error) {
			return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: "pong"}}}, nil, nil
		})
		_ = server.Run(context.Background(), &mcp.StdioTransport{})
		return
	}
	os.Exit(m.Run())
}

func TestUserStdioServerOutlivesTurnAndNeedsApproval(t *testing.T) {
	var servers userServers
	defer servers.close()
	config := []agent.MCPServer{{Name: "helper", Transport: "stdio", Command: os.Args[0], Args: []string{"mcp-helper"}}}
	turn, cancel := context.WithCancel(context.Background())
	tools, err := servers.tools(turn, t.TempDir(), config)
	cancel()
	if err != nil || len(tools) != 1 || tools[0].Name != "mcp_helper_echo" || !tools[0].RequiresApproval {
		t.Fatalf("tools=%+v err=%v", tools, err)
	}
	// The next turn reuses the same process.
	tools, err = servers.tools(context.Background(), t.TempDir(), config)
	if err != nil {
		t.Fatal(err)
	}
	if out, err := tools[0].Run(context.Background(), json.RawMessage(`{}`)); err != nil || out != "pong" {
		t.Fatalf("out=%q err=%v", out, err)
	}
	if ok, _ := newPlanningGate(true, true, false, nil, "x").allow(agent.Call{Name: tools[0].Name}, tools[0]); ok {
		t.Fatal("user tool allowed before the plan")
	}
	if tools, err = servers.tools(context.Background(), "", nil); err != nil || len(tools) != 0 {
		t.Fatalf("removed server still exposed: %+v %v", tools, err)
	}
}
