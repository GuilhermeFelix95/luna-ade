package git

import "testing"

func TestParseWorktreesPorcelain(t *testing.T) {
	raw := `worktree /repo
HEAD 1111111111111111111111111111111111111111
branch refs/heads/main

worktree /wt-feature
HEAD 2222222222222222222222222222222222222222
branch refs/heads/feat/test

worktree /wt-detached
HEAD 3333333333333333333333333333333333333333
detached
`
	list := parseWorktrees(raw)
	if len(list) != 3 {
		t.Fatalf("expected 3 worktrees, got %d: %+v", len(list), list)
	}
	if list[0].Path != "/repo" || list[0].Branch != "main" || list[0].Detached {
		t.Fatalf("unexpected entry 0: %+v", list[0])
	}
	if list[1].Path != "/wt-feature" || list[1].Branch != "feat/test" {
		t.Fatalf("unexpected entry 1: %+v", list[1])
	}
	if list[2].Path != "/wt-detached" || !list[2].Detached || list[2].Branch != "" {
		t.Fatalf("unexpected entry 2: %+v", list[2])
	}
}
