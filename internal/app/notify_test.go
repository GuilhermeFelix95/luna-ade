package app

import (
	"testing"

	"luna/internal/core"
	"luna/internal/services"
)

func TestTheNoticeNamesTheCLIAndProjectWithoutMarkup(t *testing.T) {
	for _, c := range []struct {
		notice services.Notice
		body   string
	}{
		{services.Notice{Kind: services.NoticeAsk, AgentID: core.AgentClaudeACP, Project: "a<b>&"},
			"Claude pede permissão · a&lt;b&gt;&amp;"},
		{services.Notice{Kind: services.NoticeDone, AgentID: core.AgentCodex}, "Codex terminou · Sem projeto"},
		{services.Notice{Kind: services.NoticeExit, AgentID: core.AgentOpenCodeTerminal, Project: "p"},
			"A CLI encerrou · p"},
		{services.Notice{Kind: services.NoticeError, AgentID: core.AgentAntigravity, Project: "p"},
			"Antigravity parou com um erro · p"},
	} {
		if _, body := noticeText(c.notice); body != c.body {
			t.Errorf("%q, want %q", body, c.body)
		}
	}
}
