package services

import (
	"bytes"
	"net/http"
	"strings"
	"testing"
)

func TestMCPHTTPServerSecurity(t *testing.T) {
	srv, err := newMCPHTTPServer(func(w http.ResponseWriter, _ *http.Request, _ string, req rpcRequest) {
		writeRPC(w, rpcResponse{JSONRPC: "2.0", ID: req.ID, Result: "ok"})
	})
	if err != nil {
		t.Fatal(err)
	}
	defer srv.close()

	validURL := srv.url("s1")
	payload := `{"jsonrpc":"2.0","id":1,"method":"ping"}`

	// 1. Valid request succeeds.
	resp, err := http.Post(validURL, "application/json", strings.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("valid request status = %d, want 200", resp.StatusCode)
	}

	// 2. Wrong token returns 401.
	badURL := "http://" + srv.addr + "/mcp/wrongtoken/s1"
	resp, err = http.Post(badURL, "application/json", strings.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("wrong token status = %d, want 401", resp.StatusCode)
	}

	// 3. Cross-origin request (Origin header) returns 403.
	req, _ := http.NewRequest(http.MethodPost, validURL, strings.NewReader(payload))
	req.Header.Set("Origin", "https://evil.example")
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("origin header status = %d, want 403", resp.StatusCode)
	}

	// 4. DNS rebinding (non-loopback Host header) returns 403.
	req, _ = http.NewRequest(http.MethodPost, validURL, strings.NewReader(payload))
	req.Host = "evil.example:" + srv.port
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusForbidden {
		t.Fatalf("bad host status = %d, want 403", resp.StatusCode)
	}

	// 5. Oversized body returns 413.
	var big bytes.Buffer
	big.WriteString(`{"jsonrpc":"2.0","id":1,"method":"ping","params":"`)
	big.Write(bytes.Repeat([]byte("a"), maxMCPBodyBytes+1024))
	big.WriteString(`"}`)
	resp, err = http.Post(validURL, "application/json", &big)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body status = %d, want 413", resp.StatusCode)
	}
}
