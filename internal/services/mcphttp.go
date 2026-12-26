package services

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const maxMCPBodyBytes = 2 << 20 // 2 MiB

// mcpHTTPServer is the shared loopback-only JSON-RPC HTTP transport used by
// Luna's local MCP servers (luna-question and luna-plugins).
//
// Security properties:
//   - Bound strictly to 127.0.0.1:0.
//   - Authenticated with a per-server random 128-bit secret in the URL path
//     (/mcp/<secret>/<key>), checked in constant time.
//   - Rejects any request carrying an Origin header (blocks cross-site browser requests).
//   - Rejects any Host header other than 127.0.0.1:<port> or localhost:<port>
//     (blocks DNS rebinding).
//   - Caps request body size to 2 MiB and enforces HTTP server timeouts.
type mcpHTTPServer struct {
	ln       net.Listener
	srv      *http.Server
	addr     string
	port     string
	secret   string
	baseURL  string
	dispatch func(w http.ResponseWriter, r *http.Request, key string, req rpcRequest)
	once     sync.Once
}

func newMCPHTTPServer(dispatch func(w http.ResponseWriter, r *http.Request, key string, req rpcRequest)) (*mcpHTTPServer, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return nil, err
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	addr := ln.Addr().String()
	_, port, _ := net.SplitHostPort(addr)
	secret := hex.EncodeToString(raw[:])
	s := &mcpHTTPServer{
		ln:       ln,
		addr:     addr,
		port:     port,
		secret:   secret,
		baseURL:  "http://" + addr + "/mcp/" + secret + "/",
		dispatch: dispatch,
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/mcp/", s.handle)
	s.srv = &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go func() { _ = s.srv.Serve(ln) }()
	return s, nil
}

func (s *mcpHTTPServer) url(key string) string {
	return s.baseURL + key
}

func (s *mcpHTTPServer) close() {
	if s == nil {
		return
	}
	s.once.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = s.srv.Shutdown(ctx)
		_ = s.ln.Close()
	})
}

func (s *mcpHTTPServer) validHost(host string) bool {
	return host == s.addr || host == "localhost:"+s.port || host == "[::1]:"+s.port
}

func (s *mcpHTTPServer) handle(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if r.Header.Get("Origin") != "" {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	if !s.validHost(r.Host) {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	rest := strings.TrimPrefix(r.URL.Path, "/mcp/")
	tok, key, ok := strings.Cut(rest, "/")
	if !ok || key == "" || strings.Contains(key, "/") {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	if subtle.ConstantTimeCompare([]byte(tok), []byte(s.secret)) != 1 {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxMCPBodyBytes)
	var req rpcRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			w.WriteHeader(http.StatusRequestEntityTooLarge)
			return
		}
		writeRPC(w, rpcResponse{JSONRPC: "2.0", Error: &rpcError{Code: -32700, Message: "invalid json"}})
		return
	}
	if len(req.ID) == 0 || string(req.ID) == "null" {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	s.dispatch(w, r, key, req)
}
