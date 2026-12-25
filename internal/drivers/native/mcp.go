package native

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"luna/internal/agent"
)

const maxToolOutput = 100_000

var toolNamePattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

type remoteTools struct {
	session *mcp.ClientSession
	tools   []agent.Tool
}

// connectMCP exposes session-specific local services. Browser tools require
// approval because annotations from a server are not a trust boundary.
func connectMCP(ctx context.Context, address, prefix string, needsApproval bool) (*remoteTools, error) {
	if err := agent.ValidateEndpoint(address); err != nil {
		return nil, err
	}
	return connectTransport(ctx, &mcp.StreamableClientTransport{Endpoint: address, DisableStandaloneSSE: true, HTTPClient: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, prefix, needsApproval)
}

func connectTransport(ctx context.Context, transport mcp.Transport, prefix string, needsApproval bool) (*remoteTools, error) {
	client := mcp.NewClient(&mcp.Implementation{Name: "luna-agent", Version: "1"}, nil)
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	session, err := client.Connect(ctx, transport, nil)
	if err != nil {
		return nil, fmt.Errorf("agent: MCP connection failed: %w", err)
	}
	result := &remoteTools{session: session}
	var cursor string
	for {
		list, err := session.ListTools(ctx, &mcp.ListToolsParams{Cursor: cursor})
		if err != nil {
			_ = session.Close()
			return nil, fmt.Errorf("agent: MCP tools unavailable: %w", err)
		}
		for _, remote := range list.Tools {
			schema, err := json.Marshal(remote.InputSchema)
			if err != nil || remote.Name == "" {
				_ = session.Close()
				return nil, errors.New("agent: invalid MCP tool")
			}
			if len(schema) == 0 || string(schema) == "null" {
				schema = json.RawMessage(`{"type":"object","properties":{}}`)
			}
			name := remote.Name
			toolName := prefix + name
			// Providers reject the whole request over one invalid tool name.
			if !toolNamePattern.MatchString(toolName) {
				continue
			}
			result.tools = append(result.tools, agent.Tool{Name: toolName, Description: remote.Description, Schema: schema, RequiresApproval: needsApproval, Run: func(callCtx context.Context, input json.RawMessage) (string, error) {
				response, err := session.CallTool(callCtx, &mcp.CallToolParams{Name: name, Arguments: input})
				if err != nil {
					return "", err
				}
				var text []string
				for _, content := range response.Content {
					switch item := content.(type) {
					case *mcp.TextContent:
						text = append(text, item.Text)
					case *mcp.ImageContent:
						text = append(text, fmt.Sprintf("[imagem %s (%d bytes)]", item.MIMEType, len(item.Data)))
					case *mcp.EmbeddedResource:
						if item.Resource != nil && item.Resource.Text != "" {
							text = append(text, item.Resource.Text)
						} else if item.Resource != nil {
							text = append(text, fmt.Sprintf("[recurso %s]", item.Resource.URI))
						}
					default:
						text = append(text, fmt.Sprintf("[conteúdo %T]", content))
					}
				}
				joined := strings.Join(text, "\n")
				if len(joined) > maxToolOutput {
					joined = strings.ToValidUTF8(joined[:maxToolOutput], "") + "\n[saída truncada]"
				}
				if response.IsError {
					return joined, errors.New("MCP tool reported an error")
				}
				return joined, nil
			}})
		}
		if list.NextCursor == "" {
			break
		}
		cursor = list.NextCursor
	}
	return result, nil
}
