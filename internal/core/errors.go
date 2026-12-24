// Package core holds Luna's domain types.
package core

import "errors"

// Error codes are part of the UI contract (specs/api.md).
var (
	ErrUntrusted     = errors.New("untrusted_project")
	ErrAgentNotFound = errors.New("agent_not_found")
	ErrNotRunning    = errors.New("not_running")
	ErrNotARepo      = errors.New("not_a_repo")
	ErrNoCommits     = errors.New("no_commits")
	ErrGit           = errors.New("git_failed")
	ErrNotFound      = errors.New("not_found")
	ErrHasSessions   = errors.New("project_has_sessions")
	ErrOutsidePath   = errors.New("path_outside_worktree")
	ErrAuthRequired  = errors.New("auth_required")
	ErrNoAdapter     = errors.New("adapter_not_found")
	ErrBusy          = errors.New("busy")
	ErrAgentFailed   = errors.New("agent_failed")
	ErrFileChanged   = errors.New("file_changed")
	ErrUnsupported   = errors.New("unsupported_file")
	ErrNoEditor      = errors.New("editor_not_found")
)
