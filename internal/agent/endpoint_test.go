package agent

import "testing"

func TestValidateEndpoint(t *testing.T) {
	for _, tt := range []struct {
		address string
		valid   bool
	}{
		{"https://api.example.com/v1", true}, {"http://localhost:11434/v1", true}, {"http://127.0.0.1:8080/v1", true}, {"http://[::1]:8080/v1", true},
		{"http://example.com/v1", false}, {"http://localhost.example.com/v1", false}, {"https://user:password@example.com", false}, {"file:///tmp/x", false},
	} {
		t.Run(tt.address, func(t *testing.T) {
			if got := ValidateEndpoint(tt.address); (got == nil) != tt.valid {
				t.Fatalf("ValidateEndpoint(%q) = %v", tt.address, got)
			}
		})
	}
}
