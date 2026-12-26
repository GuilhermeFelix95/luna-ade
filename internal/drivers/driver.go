// Package drivers defines how Luna talks to external agent processes.
package drivers

import (
	"context"

	"luna/internal/core"
)

// StartConfig describes one agent process.
type StartConfig struct {
	Dir        string
	Env        []string
	Cols, Rows uint16
	Args       []string // added to the program's own
}

// Event is either Output or Exit.
type Event interface{ event() }

// Output carries raw terminal bytes.
type Output struct{ Data []byte }

// Exit is the last event of a run.
type Exit struct{ Code int }

func (Output) event() {}
func (Exit) event()   {}

// Terminal is a running process attached to a PTY.
type Terminal interface {
	// Events is closed after Exit. The caller must drain it.
	Events() <-chan Event
	Write(p []byte) error
	Resize(cols, rows uint16) error
	// Stop ends the whole process group.
	Stop() error
}

// Driver starts processes of one agent.
type Driver interface {
	Start(ctx context.Context, cfg StartConfig) (Terminal, error)
}

// Converser opens structured conversations with an agent.
type Converser interface {
	Open(ctx context.Context, cfg ConversationConfig) (Conversation, error)
}

// ConversationConfig says where the agent works.
type ConversationConfig struct {
	SessionID         string // stable Luna session identifier, empty for a catalog probe
	AttachmentDir     string // owned session attachment directory
	PlanAutoImplement bool   // execute after planning, when Question is set
	Dir               string
	ResumeID          string // empty: new conversation
	AllowAll          bool   // act without asking, as the user chose for the session
	Browser           string // address of the browser's MCP server, or ""
	Question          string // address of Luna's ask_question MCP server, or ""
	PluginTools       string // address of Luna's plugin tools MCP server, or ""
	SystemPrompt      string // optional extra system instructions (e.g. luna-prompt-system)
	// Later, when set, has the program start in Dir at once and the conversation
	// wait for the folder that comes through it.
	Later <-chan string
}

// Conversation is a running agent that takes prompts.
type Conversation interface {
	Events() <-chan Event // closed when the process ends
	// Prompt starts a turn and returns at once; TurnEnd reports its end.
	// Files go where the text marks them; more is sent along with the message,
	// as further blocks of the same prompt.
	Prompt(text string, files []File, more ...string)
	// Cancel ends the turn and answers pending requests as cancelled.
	Cancel() error
	Respond(requestID, optionID string) error
	Options() core.ModelOptions
	// Commands waits, until ctx ends, for the agent to publish its commands.
	Commands(ctx context.Context) []core.Command
	// SetOption changes the model or the effort for the next turns. A value the
	// agent does not offer is core.ErrNotFound.
	SetOption(ctx context.Context, kind, value string) error
	Stop() error
	// Ref identifies the conversation for a later resume.
	Ref() string
	Resumed() bool
	// CanResume says the agent can take this conversation up again later.
	CanResume() bool
}

// Text is a piece of the agent's answer or reasoning.
type Text struct {
	Text    string
	Thought bool
	ID      string // the message it belongs to, when the agent says
}

// ToolCall reports a tool use. Empty fields keep their previous value.
type ToolCall struct {
	ID, Title, Status string
	Input, Output     string
	Images            []Image
}

// File is an attachment of the user's message, at [Mark] in its text.
type File struct {
	Mark, Name, Path string
	Mime             string // set for pictures
}

// Image is a picture a tool returned.
type Image struct {
	Mime string
	Data []byte
}

// Context is how full the agent's context window is, as the agent reports it.
type Context struct{ Usage core.ContextUsage }

// Billing reports measured token usage and estimated API cost.
type Billing struct{ Usage core.AgentUsage }

// Plan replaces the agent's plan.
type Plan struct{ Entries []core.PlanEntry }

// Permission asks the user before an action.
type Permission struct {
	RequestID, Title, Detail string
	Options                  []core.Option
}

// TurnEnd closes a turn started by Prompt.
type TurnEnd struct{ Err error }

func (Text) event()       {}
func (ToolCall) event()   {}
func (Context) event()    {}
func (Billing) event()    {}
func (Plan) event()       {}
func (Permission) event() {}
func (TurnEnd) event()    {}
