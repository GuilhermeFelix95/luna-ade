package native

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"sync"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"luna/internal/agent"
	"luna/internal/proctree"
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
		remotes := make([]*remoteTools, len(servers))
		errs := make([]error, len(servers))
		var wg sync.WaitGroup
		for i, server := range servers {
			wg.Add(1)
			go func(idx int, srv agent.MCPServer) {
				defer wg.Done()
				remotes[idx], errs[idx] = connectUserServer(ctx, dir, srv)
			}(i, server)
		}
		wg.Wait()
		for i, cerr := range errs {
			if cerr != nil {
				for _, r := range remotes {
					if r != nil {
						_ = r.session.Close()
					}
				}
				return nil, fmt.Errorf("servidor MCP %q indisponível: %w", servers[i].Name, cerr)
			}
		}
		u.remotes = remotes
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
	proctree.Lead(cmd)
	return connectTransport(ctx, &mcp.CommandTransport{Command: cmd}, prefix, true)
}
