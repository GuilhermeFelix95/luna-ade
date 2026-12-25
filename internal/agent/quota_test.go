package agent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOpenKodoUsageBecomesWindows(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/api/plugin/usage" || r.Header.Get("Authorization") != "Bearer chave" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = w.Write([]byte(`{"plan":"Pro","window_5h_used_pct":94.4,"window_7d_used_pct":38.6,"plan_used_pct":19.3,"resets_5h_at":"2026-11-30T16:11:44Z","period_end":"2026-12-30T10:02:22Z"}`))
	}))
	defer server.Close()
	report := fetchQuota(context.Background(), server.URL+"/api/plugin/usage", "chave", nil)
	if report.Error != "" || report.Plan != "Pro" || len(report.Windows) != 3 {
		t.Fatalf("%+v", report)
	}
	five, week, month := report.Windows[0], report.Windows[1], report.Windows[2]
	if five.Minutes != 300 || five.Percent != 94.4 || five.ResetsAt != 1796055104 || week.Minutes != 10080 || week.ResetsAt != 0 || month.Minutes != 43200 {
		t.Fatalf("%+v", report.Windows)
	}
	if bad := fetchQuota(context.Background(), server.URL+"/api/plugin/usage", "outra", nil); bad.Error != "failed" || calls != 2 {
		t.Fatalf("%+v", bad)
	}
}

func TestOnlyOpenKodoReceivesTheKey(t *testing.T) {
	for base, want := range map[string]bool{
		"https://api.openkodo.ai/v1":           true,
		"https://api.openkodo.ai":              true,
		"http://api.openkodo.ai/v1":            false,
		"https://api.openkodo.ai.evil.test/v1": false,
		"https://evil.test/api.openkodo.ai":    false,
		"https://api.openai.com/v1":            false,
		"":                                     false,
	} {
		if got := quotaURL(base) != ""; got != want {
			t.Errorf("%q: %v", base, got)
		}
	}
}
