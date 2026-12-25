package agent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCatalogUsesHighestInputRateAndCaches(t *testing.T) {
	requests := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.UserAgent() == "" {
			t.Error("missing user agent")
		}
		_, _ = w.Write([]byte(`{"anthropic":{"models":{"model-a":{"last_updated":"2026-01-01","cost":{"input":3,"output":15,"cache_write":3.75,"context_over_200k":{"input":6,"output":22}}}}}}`))
	}))
	defer s.Close()
	c := &PricingCatalog{url: s.URL, client: s.Client()}
	for i := 0; i < 2; i++ {
		q, err := c.Lookup(context.Background(), "anthropic", "model-a")
		if err != nil || q.InputMicros != 6000000 || q.OutputMicros != 22000000 || q.Updated != "2026-01-01" {
			t.Fatalf("q=%+v err=%v", q, err)
		}
	}
	if requests != 1 {
		t.Fatalf("requests=%d", requests)
	}
}
func TestCatalogDoesNotGuessCompatiblePrice(t *testing.T) {
	c := NewPricingCatalog()
	if _, err := c.Lookup(context.Background(), "compatible", "model"); err == nil {
		t.Fatal("guessed compatible price")
	}
}
