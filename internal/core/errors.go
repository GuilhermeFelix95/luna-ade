// Package core holds Luna's domain types.
package core

import "errors"

// Error codes are part of the UI contract (specs/api.md).
var (
	ErrAgentNotFound = errors.New("agent_not_found")
	ErrNotRunning    = errors.New("not_running")
	ErrNotADir       = errors.New("not_a_folder")
	ErrNotIsolated   = errors.New("not_isolated")
	ErrNoUndo        = errors.New("no_undo")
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
	ErrNoRemote      = errors.New("no_remote")
	ErrNoMessage     = errors.New("empty_message")
	ErrNoneToCommit  = errors.New("nothing_to_commit")
	ErrWrongBranch   = errors.New("wrong_branch")
	ErrNoIdentity    = errors.New("no_identity")
	ErrRepoChanged   = errors.New("repo_changed")
	ErrNoGitHubCLI   = errors.New("gh_unavailable")
	ErrNotPushed     = errors.New("not_pushed")
	ErrLoginRequired = errors.New("login_required")
	ErrNoCodex       = errors.New("codex_not_found")
	ErrNoCodexACP    = errors.New("codex_adapter_not_found")
	ErrNoOpenCode    = errors.New("opencode_not_found")
	ErrNoAntigravity = errors.New("antigravity_not_found")
	ErrUpdateFailed  = errors.New("update_failed")
)
