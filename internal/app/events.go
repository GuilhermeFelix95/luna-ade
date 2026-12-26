// Package app adapts Luna's services to Wails.
package app

import (
	"encoding/base64"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/core"
	"luna/internal/services"
)

// Output is a chunk of terminal output; Data is base64 so that a split UTF-8
// sequence survives the trip.
type Output struct {
	SessionID string `json:"sessionId"`
	Seq       uint64 `json:"seq"`
	Data      string `json:"data"`
}

// Status reports a session's new status.
type Status struct {
	SessionID string `json:"sessionId"`
	Status    string `json:"status"`
	ExitCode  int    `json:"exitCode"`
}

// ShellExit reports the end of a conversation session's shell.
type ShellExit struct {
	SessionID string `json:"sessionId"`
	ExitCode  int    `json:"exitCode"`
}

// Item is a new or changed conversation item.
type Item struct {
	SessionID string    `json:"sessionId"`
	Item      core.Item `json:"item"`
}

// ItemDelta is an incremental text chunk appended to a streaming item.
type ItemDelta struct {
	SessionID string         `json:"sessionId"`
	Delta     core.ItemDelta `json:"delta"`
}

// CodexLogin notifies the UI when the local OAuth callback completes.
type CodexLogin struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

// WorktreeChanged notifies the UI that files or git refs changed in a session's worktree.
type WorktreeChanged struct {
	SessionID string `json:"sessionId"`
}

func init() {
	application.RegisterEvent[CodexLogin]("codex.login")
	application.RegisterEvent[LoginExit]("login.exit")
	application.RegisterEvent[LoginOutput]("login.output")
	application.RegisterEvent[ShellExit]("shell.exit")
	application.RegisterEvent[Messages]("session.queue")
	application.RegisterEvent[Attachments]("attachments.dropped")
	application.RegisterEvent[Returned]("session.returned")
	application.RegisterEvent[Catalog]("agent.catalog")
	application.RegisterEvent[Item]("session.item")
	application.RegisterEvent[ItemDelta]("session.item.delta")
	application.RegisterEvent[Context]("session.context")
	application.RegisterEvent[Billing]("session.billing")
	application.RegisterEvent[Output]("terminal.output")
	application.RegisterEvent[Status]("session.status")
	application.RegisterEvent[Opened]("session.open")
	application.RegisterEvent[services.PrepRun]("session.prep")
	application.RegisterEvent[WorktreeChanged]("worktree.changed")
	application.RegisterEvent[NoticeSound]("notify.sound")
	application.RegisterEvent[application.Void]("window.unsaved")
}

// Messages are the user's own, not yet sent.
type Messages struct {
	SessionID string   `json:"sessionId"`
	Texts     []string `json:"texts"`
}

// Returned are messages handed back to the box, with what they attached.
type Returned struct {
	SessionID string         `json:"sessionId"`
	Messages  []core.Message `json:"messages"`
}

// Queue implements services.Sink.
func (Events) Queue(sessionID string, texts []string) {
	application.Get().Event.Emit("session.queue", Messages{sessionID, texts})
}

// Returned implements services.Sink.
func (Events) Returned(sessionID string, messages []core.Message) {
	application.Get().Event.Emit("session.returned", Returned{sessionID, messages})
}

// Catalog says an agent's models or commands changed.
type Catalog struct {
	AgentID string `json:"agentId"`
}

// Catalog tells the UI to read them again.
func (Events) Catalog(agentID string) {
	application.Get().Event.Emit("agent.catalog", Catalog{agentID})
}

// LoginOutput is what a login command shows; Data is base64.
type LoginOutput struct {
	Data string `json:"data"`
}

// LoginExit reports the end of a login command.
type LoginExit struct {
	ExitCode int `json:"exitCode"`
}

// Context is how full a session's context window is.
type Context struct {
	SessionID string            `json:"sessionId"`
	Usage     core.ContextUsage `json:"usage"`
}

// Events sends service notifications to the UI.
type Events struct{}

// Output implements services.Sink.
func (Events) Output(sessionID string, seq uint64, data []byte) {
	application.Get().Event.Emit("terminal.output",
		Output{sessionID, seq, base64.StdEncoding.EncodeToString(data)})
}

// Status implements services.Sink.
func (Events) Status(sessionID, status string, exitCode int) {
	application.Get().Event.Emit("session.status", Status{sessionID, status, exitCode})
}

// ShellExit implements services.Sink.
func (Events) ShellExit(sessionID string, exitCode int) {
	application.Get().Event.Emit("shell.exit", ShellExit{sessionID, exitCode})
}

// Context implements services.Sink.
func (Events) Context(sessionID string, usage core.ContextUsage) {
	application.Get().Event.Emit("session.context", Context{sessionID, usage})
}

// Item implements services.Sink.
func (Events) Item(sessionID string, item core.Item) {
	application.Get().Event.Emit("session.item", Item{sessionID, item})
}

// ItemDelta implements services.DeltaSink.
func (Events) ItemDelta(sessionID string, delta core.ItemDelta) {
	application.Get().Event.Emit("session.item.delta", ItemDelta{sessionID, delta})
}

// LoginOutput implements services.LoginSink.
func (Events) LoginOutput(data []byte) {
	application.Get().Event.Emit("login.output", LoginOutput{base64.StdEncoding.EncodeToString(data)})
}

// LoginExit implements services.LoginSink.
func (Events) LoginExit(code int) { application.Get().Event.Emit("login.exit", LoginExit{code}) }

// Prep tells the UI how the preparation of a copy goes.
func (Events) Prep(run services.PrepRun) { application.Get().Event.Emit("session.prep", run) }

// WorktreeChanged tells the UI to refresh git status for a session.
func (Events) WorktreeChanged(sessionID string) {
	application.Get().Event.Emit("worktree.changed", WorktreeChanged{sessionID})
}

// Billing is native agent usage for one session.
type Billing struct {
	SessionID string          `json:"sessionId"`
	Usage     core.AgentUsage `json:"usage"`
}

func (Events) Billing(id string, usage core.AgentUsage) {
	application.Get().Event.Emit("session.billing", Billing{id, usage})
}
