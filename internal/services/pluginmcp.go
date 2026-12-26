package services

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// pluginMCPServer exposes loaded plugin tools over localhost HTTP JSON-RPC so
// external ACP CLIs (Claude Code, Codex, OpenCode, Antigravity) can invoke them.
type pluginMCPServer struct {
	plugins *Plugins
	ln      net.Listener
	srv     *http.Server
	baseURL string
	once    sync.Once

	mu     sync.Mutex
	tokens map[string]string // spare token -> bound sessionID ("" until bound)
}

func newPluginMCPServer(p *Plugins) (*pluginMCPServer, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	m := &pluginMCPServer{
		plugins: p,
		ln:      ln,
		baseURL: "http://" + ln.Addr().String() + "/mcp/",
		tokens:  map[string]string{},
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/mcp/", m.handle)
	m.srv = &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	go func() { _ = m.srv.Serve(ln) }()
	return m, nil
}

func (m *pluginMCPServer) close() {
	if m == nil {
		return
	}
	m.once.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = m.srv.Shutdown(ctx)
		_ = m.ln.Close()
	})
}

func (m *pluginMCPServer) url(sessionID string) string {
	return m.baseURL + sessionID
}

func (p *Plugins) ensureMCPServer() *pluginMCPServer {
	if p == nil || p.safe || len(p.Tools()) == 0 {
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.mcp == nil {
		srv, err := newPluginMCPServer(p)
		if err != nil {
			return nil
		}
		p.mcp = srv
	}
	return p.mcp
}

// MCPURL returns the session-scoped MCP HTTP endpoint exposing plugin tools,
// or "" when no plugin tools are loaded.
func (p *Plugins) MCPURL(sessionID string) string {
	if sessionID == "" {
		return ""
	}
	srv := p.ensureMCPServer()
	if srv == nil {
		return ""
	}
	return srv.url(sessionID)
}

// MCPSpareURL mints a temporary token URL for a pre-opened (spare) agent whose
// session does not exist yet. Call BindMCPToken once the spare is claimed by a
// session, or DropMCPToken if it is discarded.
func (p *Plugins) MCPSpareURL() (token, url string) {
	srv := p.ensureMCPServer()
	if srv == nil {
		return "", ""
	}
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", ""
	}
	token = "spare-" + hex.EncodeToString(raw[:])
	srv.mu.Lock()
	srv.tokens[token] = ""
	srv.mu.Unlock()
	return token, srv.url(token)
}

// BindMCPToken associates a previously minted spare token with a real session ID.
func (p *Plugins) BindMCPToken(token, sessionID string) {
	if p == nil || token == "" || sessionID == "" {
		return
	}
	p.mu.Lock()
	srv := p.mcp
	p.mu.Unlock()
	if srv == nil {
		return
	}
	srv.mu.Lock()
	if _, ok := srv.tokens[token]; ok {
		srv.tokens[token] = sessionID
	}
	srv.mu.Unlock()
}

// DropMCPToken removes an unclaimed spare token.
func (p *Plugins) DropMCPToken(token string) {
	if p == nil || token == "" {
		return
	}
	p.mu.Lock()
	srv := p.mcp
	p.mu.Unlock()
	if srv == nil {
		return
	}
	srv.mu.Lock()
	delete(srv.tokens, token)
	srv.mu.Unlock()
}

func (m *pluginMCPServer) resolveSession(key string) (string, bool) {
	if !strings.HasPrefix(key, "spare-") {
		return key, true
	}
	m.mu.Lock()
	sid, ok := m.tokens[key]
	m.mu.Unlock()
	if !ok || sid == "" {
		return "", false
	}
	return sid, true
}

func (m *pluginMCPServer) handle(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	key := strings.TrimPrefix(r.URL.Path, "/mcp/")
	if key == "" || strings.Contains(key, "/") {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	var req rpcRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeRPC(w, rpcResponse{JSONRPC: "2.0", Error: &rpcError{Code: -32700, Message: "invalid json"}})
		return
	}
	if len(req.ID) == 0 || string(req.ID) == "null" {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	switch req.Method {
	case "initialize":
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": "2025-06-18",
				"capabilities":    map[string]any{"tools": map[string]any{}},
				"serverInfo":      map[string]any{"name": "luna-plugins", "version": "1"},
			},
		})
	case "tools/list":
		list := m.plugins.Tools()
		out := make([]map[string]any, 0, len(list))
		for _, item := range list {
			name := "plugin__" + item.PluginID + "__" + item.Tool.Name
			if len(name) > 64 || !pluginToolID.MatchString(name) {
				continue
			}
			var schema any = map[string]any{"type": "object", "properties": map[string]any{}}
			if len(item.Tool.InputSchema) > 0 && string(item.Tool.InputSchema) != "null" {
				var parsed any
				if json.Unmarshal(item.Tool.InputSchema, &parsed) == nil {
					schema = parsed
				}
			}
			out = append(out, map[string]any{
				"name":        name,
				"description": item.Tool.Description,
				"inputSchema": schema,
			})
		}
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  map[string]any{"tools": out},
		})
	case "tools/call":
		sessionID, ok := m.resolveSession(key)
		if !ok {
			writeRPC(w, rpcResponse{
				JSONRPC: "2.0",
				ID:      req.ID,
				Result: map[string]any{
					"isError": true,
					"content": []map[string]any{{"type": "text", "text": "session not bound"}},
				},
			})
			return
		}
		m.handleCall(w, r, sessionID, req)
	default:
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32601, Message: "method not found"},
		})
	}
}

func (m *pluginMCPServer) handleCall(w http.ResponseWriter, r *http.Request, sessionID string, req rpcRequest) {
	var params struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(req.Params, &params); err != nil {
		writeRPC(w, rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32602, Message: "invalid params"}})
		return
	}
	parts := strings.SplitN(strings.TrimPrefix(params.Name, "plugin__"), "__", 2)
	if !strings.HasPrefix(params.Name, "plugin__") || len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		writeRPC(w, rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32602, Message: "unknown tool"}})
		return
	}
	raw, err := m.plugins.CallToolContext(r.Context(), parts[0], parts[1], params.Arguments, sessionID)
	if err != nil {
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"isError": true,
				"content": []map[string]any{{"type": "text", "text": err.Error()}},
			},
		})
		return
	}
	text := string(raw)
	const limit = 100_000
	const suffix = "\n[saída truncada]"
	if len(text) > limit {
		text = strings.ToValidUTF8(text[:limit-len(suffix)], "") + suffix
	}
	writeRPC(w, rpcResponse{
		JSONRPC: "2.0",
		ID:      req.ID,
		Result: map[string]any{
			"content": []map[string]any{{"type": "text", "text": text}},
		},
	})
}
