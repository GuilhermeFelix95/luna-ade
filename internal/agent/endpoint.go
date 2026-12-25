package agent

import (
	"errors"
	"net"
	"net/url"
	"strings"
)

// ValidateEndpoint permits HTTPS, or HTTP for an explicit loopback address.
// DNS names other than localhost are not treated as loopback.
func ValidateEndpoint(address string) error {
	u, err := url.Parse(address)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" || u.RawQuery != "" {
		return errors.New("agent: invalid endpoint")
	}
	if u.Scheme == "https" {
		return nil
	}
	if u.Scheme == "http" {
		host := u.Hostname()
		if strings.EqualFold(host, "localhost") {
			return nil
		}
		if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
			return nil
		}
	}
	return errors.New("agent: remote endpoints require HTTPS")
}
