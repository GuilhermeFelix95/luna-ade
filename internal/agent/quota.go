package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"luna/internal/core"
)

// quotaPrefix marks the usage programs that are API profiles.
const quotaPrefix = "api:"

const quotaTTL = time.Minute

type quota struct {
	report  core.Usage
	expires time.Time
}

// quotaURL is where a provider tells a key's limits, "" when it is not known to.
// The key goes nowhere else.
func quotaURL(base string) string {
	u, err := url.Parse(base)
	if err != nil || u.Scheme != "https" || u.Host != "api.openkodo.ai" {
		return ""
	}
	return "https://api.openkodo.ai/api/plugin/usage"
}

// QuotaPrograms lists the profiles whose provider reports limits.
func (p *Providers) QuotaPrograms() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	all, err := p.read()
	if err != nil {
		return nil
	}
	var out []string
	for _, v := range all {
		if quotaURL(v.BaseURL) != "" {
			out = append(out, quotaPrefix+v.ID)
		}
	}
	return out
}

// Quota asks the provider of a program from QuotaPrograms, at most once a
// minute. ok is false when the program is not an API profile.
func (p *Providers) Quota(ctx context.Context, program string) (report core.Usage, ok bool, err error) {
	id, ok := strings.CutPrefix(program, quotaPrefix)
	if !ok {
		return core.Usage{}, false, nil
	}
	p.mu.Lock()
	cached, known := p.quotas[id]
	v, key, err := p.find(id)
	p.mu.Unlock()
	if err != nil {
		return core.Usage{}, true, err
	}
	endpoint := quotaURL(v.BaseURL)
	if endpoint == "" {
		return core.Usage{}, true, errors.New("agent: este provedor não informa limite")
	}
	if known && time.Now().Before(cached.expires) {
		return cached.report, true, nil
	}
	report = fetchQuota(ctx, endpoint, key, nil)
	report.Name = v.Name
	p.mu.Lock()
	if p.quotas == nil {
		p.quotas = map[string]quota{}
	}
	p.quotas[id] = quota{report, time.Now().Add(quotaTTL)}
	p.mu.Unlock()
	return report, true, nil
}

// fetchQuota reads OpenKodo's subscription usage. A failure carries no detail:
// the answer could echo the key.
func fetchQuota(ctx context.Context, endpoint, key string, client *http.Client) core.Usage {
	failed := core.Usage{Error: "failed"}
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return failed
	}
	req.Header.Set("Authorization", "Bearer "+key)
	res, err := client.Do(req)
	if err != nil {
		return failed
	}
	defer func() { _ = res.Body.Close() }()
	var body struct {
		Plan    string   `json:"plan"`
		Five    *float64 `json:"window_5h_used_pct"`
		Week    *float64 `json:"window_7d_used_pct"`
		Month   *float64 `json:"plan_used_pct"`
		FiveAt  string   `json:"resets_5h_at"`
		WeekAt  string   `json:"resets_7d_at"`
		MonthAt string   `json:"period_end"`
	}
	if res.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&body) != nil {
		return failed
	}
	report := core.Usage{Plan: body.Plan}
	for _, w := range []struct {
		minutes int
		percent *float64
		resets  string
	}{{300, body.Five, body.FiveAt}, {10_080, body.Week, body.WeekAt}, {43_200, body.Month, body.MonthAt}} {
		if w.percent == nil {
			continue
		}
		window := core.UsageWindow{Minutes: w.minutes, Percent: *w.percent}
		if at, err := time.Parse(time.RFC3339, w.resets); err == nil {
			window.ResetsAt = at.Unix()
		}
		report.Windows = append(report.Windows, window)
	}
	if len(report.Windows) == 0 {
		return failed
	}
	return report
}
