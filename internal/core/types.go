package core

// Session statuses (specs/regras-de-negocio.md, rule 5).
const (
	StatusStarting = "starting"
	StatusRunning  = "running"
	StatusWaiting  = "waiting_approval"
	StatusIdle     = "idle"
	StatusExited   = "exited"
	StatusError    = "error"
)

// Built-in agents.
const (
	AgentLuna           = "luna-native"     // Luna native agent with user API providers
	AgentClaudeACP      = "claude-acp"      // conversation, user's API key
	AgentClaudeTerminal = "claude-terminal" // original CLI, user's login
	AgentCodex          = "codex-acp"       // conversation, user's codex login
	AgentOpenCode       = "opencode-acp"    // conversation, user's opencode login
	AgentAntigravity    = "antigravity-acp" // conversation, user's Google account

	AgentCodexTerminal       = "codex-terminal" // the CLIs as typed in a shell
	AgentOpenCodeTerminal    = "opencode-terminal"
	AgentAntigravityTerminal = "antigravity-terminal"
)

// Project is a local folder. Times are Unix seconds.
type Project struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Path      string `json:"path"`
	CreatedAt int64  `json:"createdAt"`
	Missing   bool   `json:"missing"` // not stored
	Icon      string `json:"icon"`    // data URI of the folder's own icon; not stored
}

// Session is one agent working in a folder: the project's own, or an isolated
// copy of it (a worktree on its own branch), which has a Branch.
type Session struct {
	ID         string `json:"id"`
	ProjectID  string `json:"projectId"`
	AgentID    string `json:"agentId"`
	Title      string `json:"title"`
	Branch     string `json:"branch"`
	BaseCommit string `json:"baseCommit"`
	Worktree   string `json:"worktree"`
	Status     string `json:"status"`
	// AllowAll: the user chose to let the agent act without asking.
	AllowAll   bool  `json:"allowAll"`
	CreatedAt  int64 `json:"createdAt"`
	UpdatedAt  int64 `json:"updatedAt"`
	PinnedAt   int64 `json:"pinnedAt"`
	ArchivedAt int64 `json:"archivedAt"`
	// ParentID: the conversation this worktree session is a thread of.
	ParentID string `json:"parentId"`
}

// SessionHit is one match returned by global session search.
type SessionHit struct {
	SessionID string `json:"sessionId"`
	ProjectID string `json:"projectId"`
	Title     string `json:"title"`
	Branch    string `json:"branch"`
	Status    string `json:"status"`
	Match     string `json:"match"` // "title", "branch" or "message"
	Snippet   string `json:"snippet"`
}

// Types of conversation items.
const (
	ItemUser     = "user"
	ItemMessage  = "message"
	ItemThought  = "thought"
	ItemTool     = "tool"
	ItemPlan     = "plan"
	ItemApproval = "approval"
	ItemQuestion = "question"
	ItemError    = "error"
	ItemPrep     = "prep" // a copy that was prepared
)

// Attached is a file the user sent with a message, at [Mark] in its text.
type Attached struct {
	Mark  string `json:"mark,omitempty"`
	ID    string `json:"id"`
	Name  string `json:"name"`
	Image bool   `json:"image,omitempty"`
}

// Message is what the user wrote and attached.
type Message struct {
	Text  string     `json:"text"`
	Files []Attached `json:"files,omitempty"`
}

// Item is one entry of a conversation. An item changes while it streams: Rev
// grows with each change, so a viewer keeps the newest.
type Item struct {
	Seq     int         `json:"seq"`
	Rev     int         `json:"rev"`
	At      int64       `json:"at,omitempty"` // unix seconds of its creation
	Type    string      `json:"type"`
	Text    string      `json:"text,omitempty"` // message, or what an approval would run
	Title   string      `json:"title,omitempty"`
	Status  string      `json:"status,omitempty"` // tool status
	ToolID  string      `json:"toolId,omitempty"`
	Input   string      `json:"input,omitempty"`  // what the tool was asked
	Output  string      `json:"output,omitempty"` // what it answered
	Images  []string    `json:"images,omitempty"` // names of the pictures it returned
	Files   []Attached  `json:"files,omitempty"`  // what the user attached
	Entries []PlanEntry `json:"entries,omitempty"`

	RequestID string     `json:"requestId,omitempty"`
	Options   []Option   `json:"options,omitempty"`
	Questions []Question `json:"questions,omitempty"`
	Resolved  bool       `json:"resolved,omitempty"`
	Answer    string     `json:"answer,omitempty"` // chosen option; empty: cancelled
}

// ItemDelta is an incremental text chunk appended to a streaming item.
type ItemDelta struct {
	Seq    int    `json:"seq"`
	Rev    int    `json:"rev"`
	Type   string `json:"type"`
	At     int64  `json:"at,omitempty"`
	Offset int    `json:"offset"` // 0 when starting a new streaming item
	Text   string `json:"text"`
}

// Question is one decision the agent asks the user via ask_question.
type Question struct {
	Question      string   `json:"question"`
	Options       []string `json:"options"`
	IsMultiSelect bool     `json:"isMultiSelect,omitempty"`
}

// PlanEntry is one step of the agent's plan.
type PlanEntry struct {
	Content string `json:"content"`
	Status  string `json:"status"`
}

// Option is one answer the agent offers to a permission request.
type Option struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

// IsConversation reports whether the agent is driven by ACP.
func IsConversation(agentID string) bool {
	switch agentID {
	case AgentLuna, AgentClaudeACP, AgentCodex, AgentOpenCode, AgentAntigravity:
		return true
	}
	return false
}

// IsTerminal reports whether the agent is a CLI running in a terminal.
func IsTerminal(agentID string) bool {
	switch agentID {
	case AgentClaudeTerminal, AgentCodexTerminal, AgentOpenCodeTerminal, AgentAntigravityTerminal:
		return true
	}
	return false
}

// Kinds of the choices a user makes about the agent.
const (
	KindModel  = "model"
	KindEffort = "effort"
)

// Choice is one value the agent offers.
type Choice struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Group string `json:"group,omitempty"` // heading in a list of several providers
}

// ModelOptions are the models and effort levels an agent offers, and the ones
// in use. An agent or model without effort levels has no Efforts.
type ModelOptions struct {
	Model   string   `json:"model"`
	Models  []Choice `json:"models"`
	Effort  string   `json:"effort"`
	Efforts []Choice `json:"efforts"`
}

// Command is a skill or command of an agent, typed as "@name" in a message.
type Command struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Call        string `json:"-"` // how the agent takes it
}

// AgentUsage is the native agent's accumulated usage for a Luna session.
type AgentUsage struct {
	InputTokens      int64 `json:"inputTokens"`
	OutputTokens     int64 `json:"outputTokens"`
	CostMicros       int64 `json:"costMicros"`
	CostKnown        bool  `json:"costKnown"`
	Uncertain        bool  `json:"uncertain"`
	Pending          int64 `json:"pending"`
	TokenLimit       int64 `json:"tokenLimit"`
	MoneyLimitMicros int64 `json:"moneyLimitMicros"`
}
