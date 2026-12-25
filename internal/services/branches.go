package services

import (
	"path/filepath"

	"luna/internal/core"
	"luna/internal/git"
)

// BranchState is the active branch and the local branches of a folder.
type BranchState struct {
	Current  string   `json:"current"`
	Branches []string `json:"branches"`
}

func (s *Sessions) branchDir(projectID, sessionID string) (string, error) {
	if sessionID != "" {
		v, p, err := s.load(sessionID)
		if err != nil {
			return "", err
		}
		if err := s.workdir(v, p); err != nil {
			return "", err
		}
		return v.Worktree, nil
	}
	if projectID == "" {
		return "", core.ErrNotFound
	}
	p, err := s.store.Project(projectID)
	if err != nil {
		return "", err
	}
	return p.Path, nil
}

// Branches returns the local branches of a project or session folder.
func (s *Sessions) Branches(projectID, sessionID string) (BranchState, error) {
	dir, err := s.branchDir(projectID, sessionID)
	if err != nil {
		return BranchState{}, err
	}
	current, list, err := git.Branches(dir)
	if err != nil {
		return BranchState{}, err
	}
	return BranchState{Current: current, Branches: list}, nil
}

// SwitchBranch switches to or creates a local branch in the project or session folder.
func (s *Sessions) SwitchBranch(projectID, sessionID, name string, create bool) (BranchState, error) {
	dir, err := s.branchDir(projectID, sessionID)
	if err != nil {
		return BranchState{}, err
	}
	if err := git.CheckoutBranch(dir, name, create); err != nil {
		return BranchState{}, err
	}
	current, list, err := git.Branches(dir)
	if err != nil {
		return BranchState{}, err
	}
	if sessionID != "" && current != "" {
		if v, err := s.store.Session(sessionID); err == nil && v.Branch != "" {
			if err := s.store.UpdateBranch(sessionID, current, now()); err != nil {
				return BranchState{}, err
			}
		}
	}
	return BranchState{Current: current, Branches: list}, nil
}

// WorktreeEntry describes a git worktree along with whether it is currently
// open or has an active Luna session.
type WorktreeEntry struct {
	Path          string `json:"path"`
	Head          string `json:"head"`
	Branch        string `json:"branch"`
	Detached      bool   `json:"detached"`
	Bare          bool   `json:"bare"`
	Current       bool   `json:"current"`
	Active        bool   `json:"active"`
	SessionID     string `json:"sessionId,omitempty"`
	SessionTitle  string `json:"sessionTitle,omitempty"`
	SessionStatus string `json:"sessionStatus,omitempty"`
}

// Worktrees lists every git worktree for a project or session and enriches each
// entry with matching active/non-archived Luna session information.
func (s *Sessions) Worktrees(projectID, sessionID string) ([]WorktreeEntry, error) {
	dir, err := s.branchDir(projectID, sessionID)
	if err != nil {
		return nil, err
	}
	raw, err := git.Worktrees(dir)
	if err != nil {
		return nil, err
	}
	sessions, err := s.store.Sessions()
	if err != nil {
		return nil, err
	}
	byPath := make(map[string]core.Session, len(sessions))
	for _, sess := range sessions {
		if sess.ArchivedAt != 0 || sess.Worktree == "" {
			continue
		}
		key := filepath.Clean(sess.Worktree)
		prev, exists := byPath[key]
		if !exists || isActiveStatus(sess.Status) && !isActiveStatus(prev.Status) || sess.UpdatedAt > prev.UpdatedAt && isActiveStatus(sess.Status) == isActiveStatus(prev.Status) {
			byPath[key] = sess
		}
	}
	cleanDir := filepath.Clean(dir)
	out := make([]WorktreeEntry, 0, len(raw))
	for _, wt := range raw {
		cleanPath := filepath.Clean(wt.Path)
		entry := WorktreeEntry{
			Path:     wt.Path,
			Head:     wt.Head,
			Branch:   wt.Branch,
			Detached: wt.Detached,
			Bare:     wt.Bare,
			Current:  cleanPath == cleanDir,
		}
		if sess, ok := byPath[cleanPath]; ok {
			entry.SessionID = sess.ID
			entry.SessionTitle = sess.Title
			entry.SessionStatus = sess.Status
			entry.Active = isActiveStatus(sess.Status)
		}
		out = append(out, entry)
	}
	return out, nil
}

func isActiveStatus(status string) bool {
	return status == core.StatusStarting || status == core.StatusRunning || status == core.StatusWaiting
}
