package core

// Session statuses (specs/regras-de-negocio.md, rule 5). waiting_approval and
// idle arrive with the ACP driver.
const (
	StatusStarting = "starting"
	StatusRunning  = "running"
	StatusExited   = "exited"
	StatusError    = "error"
)

// AgentClaudeTerminal is the only agent until the ACP driver exists.
const AgentClaudeTerminal = "claude-terminal"

// Project is a local git repository. Times are Unix seconds.
type Project struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Path      string `json:"path"`
	TrustedAt int64  `json:"trustedAt"` // 0: not trusted
	CreatedAt int64  `json:"createdAt"`
	Missing   bool   `json:"missing"` // not stored
}

// Session is one agent working in its own worktree and branch.
type Session struct {
	ID         string `json:"id"`
	ProjectID  string `json:"projectId"`
	AgentID    string `json:"agentId"`
	Title      string `json:"title"`
	Branch     string `json:"branch"`
	BaseCommit string `json:"baseCommit"`
	Worktree   string `json:"worktree"`
	Status     string `json:"status"`
	CreatedAt  int64  `json:"createdAt"`
	UpdatedAt  int64  `json:"updatedAt"`
	ArchivedAt int64  `json:"archivedAt"`
}
