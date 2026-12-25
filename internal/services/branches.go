package services

import (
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
		v, err := s.store.Session(sessionID)
		if err != nil {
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
	return BranchState{Current: current, Branches: list}, nil
}
