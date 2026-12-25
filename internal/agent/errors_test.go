package agent

import (
	"strings"
	"testing"
)

func TestProviderQuotaErrorIsClear(t *testing.T) {
	if got := providerStatus(429).Error(); !strings.Contains(got, "limite") || !strings.Contains(got, "cota") {
		t.Fatalf("error=%q", got)
	}
}
