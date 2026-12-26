package app

import (
	"net"
	"strconv"
	"time"
)

// VisualLocalPort checks only loopback sockets, without DNS or HTTP requests.
func (*Sessions) VisualLocalPort(host string, port int) bool {
	if port < 1 || port > 65535 {
		return false
	}
	for _, ip := range []string{"127.0.0.1", "::1"} {
		if host != "localhost" && host != ip {
			continue
		}
		conn, err := net.DialTimeout("tcp", net.JoinHostPort(ip, strconv.Itoa(port)), 500*time.Millisecond)
		if err == nil {
			_ = conn.Close()
			return true
		}
	}
	return false
}
