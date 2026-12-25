package core

// Usage is what a CLI says has been used of it. Error is "login" or "failed".
type Usage struct {
	Name    string        `json:"name,omitempty"` // when the program's id says nothing
	Plan    string        `json:"plan"`
	Windows []UsageWindow `json:"windows"`
	Tokens  *TokenUsage   `json:"tokens"`
	Error   string        `json:"error"`
}

// UsageWindow is a limit that resets: how long it lasts, how much of it is used
// and when it ends (unix seconds, 0 if unknown).
type UsageWindow struct {
	Group    string  `json:"group,omitempty"` // models it applies to, if not all
	Minutes  int     `json:"minutes"`
	Percent  float64 `json:"percent"`
	ResetsAt int64   `json:"resetsAt"`
}

// TokenUsage counts tokens used on this computer, cache left out.
type TokenUsage struct {
	Today int64 `json:"today"`
	Week  int64 `json:"week"`
}

// ContextUsage is how full a conversation's context window is, in tokens. Zero
// means the agent has not said.
type ContextUsage struct {
	Used int64 `json:"used"`
	Size int64 `json:"size"`
}
