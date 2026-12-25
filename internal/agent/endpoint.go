package agent

import (
	"errors"
	"net"
	"net/url"
	"strings"
)

// ValidateEndpoint permits HTTPS, or HTTP for an explicit loopback address.
// DNS names other than localhost are not treated as loopback.
func ValidateEndpoint(address string) error { return validateEndpoint(address, false) }

// validateEndpoint is the rule above. allowInsecure exists only for the
// evaluation binary, which may need a plain HTTP model server inside a
// container network; the product never sets it.
func validateEndpoint(address string, allowInsecure bool) error {
	u, err := url.Parse(address)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" || u.RawQuery != "" {
		return errors.New("agent: invalid endpoint")
	}
	if u.Scheme == "https" || (allowInsecure && u.Scheme == "http") {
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
