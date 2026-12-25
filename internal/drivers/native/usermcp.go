package native

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"luna/internal/agent"
)

const userToolPrefix = "mcp_"

// userServers keeps the connections to the MCP servers of the selected profile,
// reconnecting only when that list changes. Their tools always need approval.
type userServers struct {
	key     string
	remotes []*remoteTools
}

func (u *userServers) tools(ctx context.Context, dir string, servers []agent.MCPServer) ([]agent.Tool, error) {
	data, err := json.Marshal(servers)
	if err != nil {
		return nil, err
	}
	if key := string(data); key != u.key {
		u.close()
		for _, server := range servers {
			remote, err := connectUserServer(ctx, dir, server)
			if err != nil {
				u.close()
				return nil, fmt.Errorf("servidor MCP %q indisponível: %w", server.Name, err)
			}
			u.remotes = append(u.remotes, remote)
		}
		u.key = key
	}
	var tools []agent.Tool
	for _, remote := range u.remotes {
		tools = append(tools, remote.tools...)
	}
	return tools, nil
}

func (u *userServers) close() {
	for _, remote := range u.remotes {
		_ = remote.session.Close()
	}
	u.key, u.remotes = "", nil
}

func connectUserServer(ctx context.Context, dir string, server agent.MCPServer) (*remoteTools, error) {
	prefix := userToolPrefix + server.Name + "_"
	if server.Transport == "http" {
		return connectMCP(ctx, server.URL, prefix, true)
	}
	// Not CommandContext: the process outlives the turn and ends with the session.
	cmd := exec.Command(server.Command, server.Args...)
	cmd.Dir = dir
	return connectTransport(ctx, &mcp.CommandTransport{Command: cmd}, prefix, true)
}
