package usage

import "testing"

func TestAntigravityUsageIsReadByGroup(t *testing.T) {
	u, err := parseAntigravity([]byte(`{"command":{"name":"usage","data":{"groups":[
		{"name":"Gemini Models","buckets":[
			{"window":"weekly","remaining_fraction":0.25,"reset_time":"2026-12-27T06:30:08Z"},
			{"window":"5h","disabled":true,"remaining_fraction":1}]},
		{"name":"Claude and GPT models","buckets":[{"window":"5h","remaining_fraction":0}]}]}}}`))
	t.Logf("%+v %v", u.Windows, err)
	if err != nil || len(u.Windows) != 2 {
		t.Fatalf("%+v %v", u, err)
	}
	first, second := u.Windows[0], u.Windows[1]
	if first.Group != "Gemini Models" || first.Percent != 75 || first.Minutes != 10080 || first.ResetsAt == 0 {
		t.Fatalf("first: %+v", first)
	}
	if second.Percent != 100 || second.Minutes != 300 || second.ResetsAt != 0 {
		t.Fatalf("second: %+v", second)
	}
	if _, err := parseAntigravity([]byte(`{"status":"ERROR"}`)); err == nil {
		t.Fatal("an answer without limits was accepted")
	}
}
