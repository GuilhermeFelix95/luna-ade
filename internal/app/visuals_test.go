package app

import (
	"net"
	"testing"
)

func TestVisualLocalPort(t *testing.T) {
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	port := l.Addr().(*net.TCPAddr).Port
	s := new(Sessions)
	if !s.VisualLocalPort("localhost", port) {
		t.Fatal("live server unreachable")
	}
	l.Close()
	t.Logf("server stopped on port %d", port)
	if s.VisualLocalPort("127.0.0.1", port) || s.VisualLocalPort("example.org", 80) || s.VisualLocalPort("localhost", 0) {
		t.Fatal("unexpected connection")
	}
}
