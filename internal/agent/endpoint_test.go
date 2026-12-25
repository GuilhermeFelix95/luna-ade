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

func TestInsecureEndpointIsOnlyForEvaluation(t *testing.T) {
	for _, address := range []string{"http://host.docker.internal:11434/v1", "http://10.0.0.5:8000/v1"} {
		if err := ValidateEndpoint(address); err == nil {
			t.Fatalf("ValidateEndpoint(%q) accepted plain HTTP", address)
		}
		if err := validateEndpoint(address, true); err != nil {
			t.Fatalf("validateEndpoint(%q, true) = %v", address, err)
		}
	}
	if err := validateEndpoint("ftp://example.com", true); err == nil {
		t.Fatal("accepted a scheme that is neither http nor https")
	}
}
