package app

import (
	"context"
	"encoding/base64"

	"luna/internal/core"
	"luna/internal/services"
)

// Sessions is bound to the frontend.
type Sessions struct {
	service *services.Sessions
	paths   *services.Paths
}

// NewSessions binds the session use cases.
func NewSessions(service *services.Sessions, paths *services.Paths) *Sessions {
	return &Sessions{service, paths}
}

// Attachment is what the UI needs to show a session.
type Attachment struct {
	Seq      uint64 `json:"seq"`
	Data     string `json:"data"`
	ExitCode *int   `json:"exitCode"`
}

// List returns all sessions.
func (s *Sessions) List() ([]core.Session, error) { return s.service.List() }

// Create makes a session in the project's folder, or in an isolated copy.
func (s *Sessions) Create(projectID, agentID, title string, allowAll, isolate bool) (core.Session, error) {
	v, err := s.service.Create(projectID, agentID, title, allowAll, isolate)
	if err != nil {
		return v, err
	}
	return v, s.service.ApplyOfficial(v.ID, v.AgentID)
}

// Inspect tells what a new session of the project can do.
func (s *Sessions) Inspect(projectID string) (services.Folder, error) {
	return s.service.Inspect(projectID)
}

// FirstCommitPreview tells what a project's first commit would take in.
func (s *Sessions) FirstCommitPreview(projectID string) (services.FirstCommit, error) {
	return s.service.FirstCommitPreview(projectID)
}

// CreateFirstCommit makes it, once the user confirmed.
func (s *Sessions) CreateFirstCommit(projectID string) error {
	return s.service.CreateFirstCommit(projectID)
}

// Start launches the session's agent.
func (s *Sessions) Start(id string, cols, rows uint16) error {
	return s.service.Start(context.Background(), id, cols, rows)
}

// Attach returns the session's recent output.
func (s *Sessions) Attach(id string) Attachment {
	snap := s.service.Attach(id)
	return Attachment{snap.Seq, base64.StdEncoding.EncodeToString(snap.Data), snap.ExitCode}
}

// Write sends keyboard input.
func (s *Sessions) Write(id, data string) error { return s.service.Write(id, data) }

// Resize changes the terminal size.
func (s *Sessions) Resize(id string, cols, rows uint16) error {
	return s.service.Resize(id, cols, rows)
}

// Prompt sends a message to the session's agent.
func (s *Sessions) Prompt(id, text string, files []core.Attached) error {
	return s.service.Prompt(id, text, files...)
}

// BrowserOn says the session's agent has the user's browser.
func (s *Sessions) BrowserOn(id string) (bool, error) { return s.service.BrowserOn(id) }

// BrowserOff takes the browser from the session.
func (s *Sessions) BrowserOff(id string) error { return s.service.BrowserOff(id) }

// QuestionOn says @luna-question is enabled for every message in the session.
func (s *Sessions) QuestionOn(id string) (bool, error) { return s.service.QuestionOn(id) }

// SetQuestionOn enables or disables @luna-question for every message in the session.
func (s *Sessions) SetQuestionOn(id string, on bool) error { return s.service.SetQuestionOn(id, on) }

// AnswerQuestion resolves a pending ask_question round from @luna-question.
func (s *Sessions) AnswerQuestion(id, requestID string, answers []string) error {
	return s.service.AnswerQuestion(id, requestID, answers)
}

// Branches returns the active and local branches of a project or session folder.
func (s *Sessions) Branches(projectID, sessionID string) (services.BranchState, error) {
	return s.service.Branches(projectID, sessionID)
}

// SwitchBranch switches to or creates a local branch in the folder.
func (s *Sessions) SwitchBranch(projectID, sessionID, name string, create bool) (services.BranchState, error) {
	return s.service.SwitchBranch(projectID, sessionID, name, create)
}

// Worktrees returns the git worktrees of a project or session folder, marked with active sessions.
func (s *Sessions) Worktrees(projectID, sessionID string) ([]services.WorktreeEntry, error) {
	return s.service.Worktrees(projectID, sessionID)
}

// MergedSessions returns the IDs of sessions whose isolated branch is merged into the project's base branch.
func (s *Sessions) MergedSessions() (map[string]bool, error) {
	return s.service.MergedSessions()
}

// Rewind truncates a session back to the user message at seq and returns its text.
func (s *Sessions) Rewind(id string, seq int) (string, error) {
	return s.service.Rewind(id, seq)
}

// Queue returns the messages waiting for the turn to end.
func (s *Sessions) Queue(id string) []string { return s.service.Queue(id) }

// Unqueue drops one of them.
func (s *Sessions) Unqueue(id string, index int, text string) { s.service.Unqueue(id, index, text) }

// EditQueue replaces the text of a waiting message.
func (s *Sessions) EditQueue(id string, index int, oldText, newText string) {
	s.service.EditQueue(id, index, oldText, newText)
}

// PromoteQueue moves a waiting message to the front without cancelling the current turn.
func (s *Sessions) PromoteQueue(id string, index int, text string) {
	s.service.PromoteQueue(id, index, text)
}

// SendNowQueue removes a waiting message from the queue and sends it immediately
// without cancelling the turn in progress.
func (s *Sessions) SendNowQueue(id string, index int, text string) {
	s.service.SendNowQueue(id, index, text)
}

// Pin pins or unpins a session at the top of its project.
func (s *Sessions) Pin(id string, pinned bool) error { return s.service.Pin(id, pinned) }

// SetParent makes a session in a worktree a thread of a conversation.
func (s *Sessions) SetParent(id, parentID string) error { return s.service.SetParent(id, parentID) }

// Search matches sessions by title, branch or message content.
func (s *Sessions) Search(query string) ([]core.SessionHit, error) {
	return s.service.Search(query)
}

// Rename changes the session's name.
func (s *Sessions) Rename(id, title string) error { return s.service.Rename(id, title) }

// Options returns the models and effort levels of an agent; sessionID is empty
// while the session does not exist yet.
func (s *Sessions) Options(agentID, sessionID string) (core.ModelOptions, error) {
	return s.service.Options(agentID, sessionID)
}

// Choose changes the model or the effort.
func (s *Sessions) Choose(agentID, sessionID, kind, value string) (core.ModelOptions, error) {
	return s.service.Choose(agentID, sessionID, kind, value)
}

// Commands returns the skills and commands of an agent; sessionID is empty
// while the session does not exist yet.
func (s *Sessions) Commands(agentID, sessionID string) ([]core.Command, error) {
	list, err := s.service.Commands(agentID, sessionID)
	return services.WithBuiltins(list), err
}

// Switch changes the provider of a conversation.
func (s *Sessions) Switch(id, agentID string) error { return s.service.Switch(id, agentID) }

// Wake and WakeNew open an agent before the first message, behind the window.
func (s *Sessions) Wake(id string) error { return s.service.Wake(id) }

// SetVisible records which sessions are currently visible in the UI.
func (s *Sessions) SetVisible(ids []string) { s.service.SetVisible(ids) }

// WatchingWorktree reports whether fsnotify is actively watching the session's worktree.
func (s *Sessions) WatchingWorktree(id string) bool { return s.service.WatchingWorktree(id) }

// WakeNew is Wake for the new session screen.
func (s *Sessions) WakeNew(projectID, agentID string, allowAll, isolate bool) error {
	return s.service.WakeNew(projectID, agentID, allowAll, isolate)
}

// Cancel ends the current turn.
func (s *Sessions) Cancel(id string) error { return s.service.Cancel(id) }

// Respond answers a permission request.
func (s *Sessions) Respond(id, requestID, optionID string) error {
	return s.service.Respond(id, requestID, optionID)
}

// Context returns how full the session's context window is.
func (s *Sessions) Context(id string) core.ContextUsage { return s.service.Context(id) }

// HistoryPage returns a slice of the session's conversation before beforeSeq.
func (s *Sessions) HistoryPage(id string, beforeSeq, limit int) (services.HistoryPage, error) {
	return s.service.HistoryPage(id, beforeSeq, limit)
}

// Files lists the session's changed files.
func (s *Sessions) Files(id string) ([]services.File, error) { return s.service.Files(id) }

// FileDiff returns one changed file's diff.
func (s *Sessions) FileDiff(id, path string) (services.Diff, error) {
	return s.service.FileDiff(id, path)
}

// Accept stages a file whose content the user saw.
func (s *Sessions) Accept(id, path, fingerprint string) error {
	return s.service.Accept(id, path, fingerprint)
}

// Reject restores a file, keeping a backup.
func (s *Sessions) Reject(id, path, fingerprint string) error {
	return s.service.Reject(id, path, fingerprint)
}

// Edit opens a changed file in the external editor.
func (s *Sessions) Edit(id, path string) error {
	editor, err := s.paths.Find(services.ProgramEditor)
	if err != nil {
		return err
	}
	return s.service.Edit(id, path, editor)
}

// EditFile opens a file of the session's folder in the external editor.
func (s *Sessions) EditFile(id, path string) error {
	editor, err := s.paths.Find(services.ProgramEditor)
	if err != nil {
		return err
	}
	return s.service.EditFile(id, path, editor)
}

// Browse lists one folder of the session's files.
func (s *Sessions) Browse(id, dir string, showIgnored bool) ([]services.Entry, error) {
	return s.service.Browse(id, dir, showIgnored)
}

// ReadFile returns a file of the session's folder.
func (s *Sessions) ReadFile(id, path string) (services.FileContent, error) {
	return s.service.ReadFile(id, path)
}

// SaveFile writes what the user edited; print is what the edit started from.
func (s *Sessions) SaveFile(id, path, text, print string) (string, error) {
	return s.service.SaveFile(id, path, text, print)
}

// NewEntry makes an empty file or folder.
func (s *Sessions) NewEntry(id, path string, dir bool) error {
	return s.service.NewEntry(id, path, dir)
}

// Move renames or moves a file or folder.
func (s *Sessions) Move(id, from, to string) error { return s.service.Move(id, from, to) }

// Trash sends a file or folder to the system trash.
func (s *Sessions) Trash(id, path string) error { return s.service.Trash(id, path) }

// Folders lists where something can be moved to.
func (s *Sessions) Folders(id string) ([]string, error) { return s.service.Folders(id) }

// Existing tells which of the names are files of the session's folder.
func (s *Sessions) Existing(id string, names []string) (map[string]string, error) {
	return s.service.Existing(id, names)
}

// Publication describes what can be committed and sent.
func (s *Sessions) Publication(id string) (services.Publication, error) {
	return s.service.Publication(id)
}

// Commit commits the accepted files.
func (s *Sessions) Commit(id, message string) error { return s.service.Commit(id, message) }

// Push sends the branch the user confirmed.
func (s *Sessions) Push(id, head, url string) error { return s.service.Push(id, head, url) }

// CreatePR opens a pull request and returns its URL.
func (s *Sessions) CreatePR(id, title, body string) (string, error) {
	return s.service.CreatePR(id, title, body)
}

// Archive hides the session.
func (s *Sessions) Archive(id string) error { return s.service.Archive(id) }

// Unarchive shows it again.
func (s *Sessions) Unarchive(id string) error { return s.service.Unarchive(id) }

// DeletePreview counts what Delete would destroy.
func (s *Sessions) DeletePreview(id string) (services.Loss, error) {
	return s.service.DeletePreview(id)
}

// Delete removes the session and, if it was isolated, its copy and branch.
func (s *Sessions) Delete(id string) error { return s.service.Delete(id) }

// ServiceShutdown ends the agent processes when the app quits.
func (s *Sessions) ServiceShutdown() error {
	s.service.Shutdown()
	return nil
}

// PrepSetup returns what a project's new copies get, and could get.
func (s *Sessions) PrepSetup(projectID string) (services.PrepSetup, error) {
	return s.service.PrepSetup(projectID)
}

// SetPrep saves the project's preparation.
func (s *Sessions) SetPrep(projectID string, files []string, command string) error {
	return s.service.SetPrep(projectID, files, command)
}

// PrepState returns the session's preparation, running or failed.
func (s *Sessions) PrepState(id string) services.PrepRun { return s.service.PrepState(id) }

// StopPrep ends a running preparation.
func (s *Sessions) StopPrep(id string) { s.service.StopPrep(id) }

// SkipPrep lets the session start with its copy as it is.
func (s *Sessions) SkipPrep(id string) error { return s.service.SkipPrep(id) }

// AgentUsage returns measured usage of the native agent.
func (s *Sessions) AgentUsage(id string) (core.AgentUsage, error) { return s.service.AgentUsage(id) }

func (s *Sessions) FinishMerged(id string) (string, error) { return s.service.FinishMerged(id) }
