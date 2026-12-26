package services

import (
	"fmt"
	"path/filepath"
	"slices"
	"sort"
	"strings"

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

var allowedWorktreeBranchTypes = []string{
	"feat", "fix", "refactor", "chore", "docs", "test", "perf", "ci", "build", "style",
}

// RenameWorktree renames an isolated session's git branch (using <type>/<slug>,
// adding a short suffix on collision) and optionally updates the session title.
// The worktree directory on disk is kept intact so running processes keep their cwd.
func (s *Sessions) RenameWorktree(sessionID, branchType, featureSlug, title string) (core.Session, error) {
	v, p, err := s.load(sessionID)
	if err != nil {
		return core.Session{}, err
	}
	if v.Branch == "" || !s.owns(v.Worktree) {
		return core.Session{}, core.ErrNotIsolated
	}
	if err := s.workdir(v, p); err != nil {
		return core.Session{}, err
	}
	kind := strings.ToLower(strings.TrimSpace(branchType))
	if !slices.Contains(allowedWorktreeBranchTypes, kind) {
		kind = "feat"
	}
	part := slug(featureSlug)
	if part == "" || part == "sessao" {
		if t := slug(title); t != "" && t != "sessao" {
			part = t
		}
	}
	if part == "" {
		return core.Session{}, core.ErrNoMessage
	}
	current, existing, err := git.Branches(v.Worktree)
	if err != nil {
		return core.Session{}, err
	}
	oldBranch := current
	if oldBranch == "" {
		oldBranch = v.Branch
	}
	candidate := kind + "/" + part
	if candidate != oldBranch && slices.Contains(existing, candidate) {
		short := v.ID
		if len(short) > 4 {
			short = short[:4]
		}
		candidate = kind + "/" + part + "-" + short
		for i := 2; candidate != oldBranch && slices.Contains(existing, candidate); i++ {
			candidate = fmt.Sprintf("%s/%s-%s-%d", kind, part, short, i)
		}
	}
	if candidate != oldBranch {
		if err := git.RenameBranch(v.Worktree, oldBranch, candidate); err != nil {
			return core.Session{}, err
		}
	}
	if err := s.store.UpdateBranch(v.ID, candidate, now()); err != nil {
		return core.Session{}, err
	}
	v.Branch = candidate
	if trimmed := strings.TrimSpace(title); trimmed != "" {
		if err := s.Rename(v.ID, trimmed); err != nil {
			return core.Session{}, err
		}
		if r := []rune(trimmed); len(r) > maxTitle {
			trimmed = string(r[:maxTitle])
		}
		v.Title = trimmed
	}
	return v, nil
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
	wtPaths := make([]string, 0, len(raw))
	for _, wt := range raw {
		wtPaths = append(wtPaths, filepath.Clean(wt.Path))
	}
	// Map active sessions to the worktree they are most recently working in,
	// even if the session itself was started in another folder.
	workingByPath := make(map[string]core.Session)
	for _, sess := range sessions {
		if sess.ArchivedAt != 0 || !isActiveStatus(sess.Status) {
			continue
		}
		items, _, err := s.store.ItemsPage(sess.ID, 0, 20)
		if err != nil || len(items) == 0 {
			continue
		}
		if matched := detectActiveWorktree(items, wtPaths); matched != "" {
			prev, exists := workingByPath[matched]
			if !exists || sess.UpdatedAt > prev.UpdatedAt {
				workingByPath[matched] = sess
			}
		}
	}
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
		if sess, ok := workingByPath[cleanPath]; ok {
			entry.SessionID = sess.ID
			entry.SessionTitle = sess.Title
			entry.SessionStatus = sess.Status
			entry.Active = true
		} else if sess, ok := byPath[cleanPath]; ok {
			entry.SessionID = sess.ID
			entry.SessionTitle = sess.Title
			entry.SessionStatus = sess.Status
			entry.Active = isActiveStatus(sess.Status)
		}
		out = append(out, entry)
	}
	return out, nil
}

// detectActiveWorktree scans items from newest to oldest and returns the
// longest matching worktree path referenced in tool calls or messages.
func detectActiveWorktree(items []core.Item, worktreePaths []string) string {
	if len(items) == 0 || len(worktreePaths) == 0 {
		return ""
	}
	ordered := make([]string, len(worktreePaths))
	copy(ordered, worktreePaths)
	sort.Slice(ordered, func(i, j int) bool {
		return len(ordered[i]) > len(ordered[j])
	})
	for i := len(items) - 1; i >= 0; i-- {
		it := items[i]
		haystacks := []string{it.Input, it.Title, it.Text}
		for _, path := range ordered {
			if path == "" || path == "." {
				continue
			}
			for _, h := range haystacks {
				if containsPath(h, path) {
					return path
				}
			}
		}
	}
	return ""
}

func containsPath(text, path string) bool {
	if text == "" || path == "" {
		return false
	}
	idx := 0
	for {
		pos := strings.Index(text[idx:], path)
		if pos < 0 {
			return false
		}
		end := idx + pos + len(path)
		if end == len(text) {
			return true
		}
		next := text[end]
		if next == '/' || next == '\\' || next == '"' || next == '\'' || next == ' ' || next == '\t' || next == '\n' || next == '\r' || next == ':' || next == ',' || next == ';' || next == ')' {
			return true
		}
		idx += pos + 1
	}
}

func isActiveStatus(status string) bool {
	return status == core.StatusStarting || status == core.StatusRunning || status == core.StatusWaiting
}

// MergedSessions returns a map of session IDs whose isolated branch has been
// merged into the project's base branch (excluding freshly created branches
// with no new commits beyond BaseCommit).
func (s *Sessions) MergedSessions() (map[string]bool, error) {
	sessions, err := s.store.Sessions()
	if err != nil {
		return nil, err
	}
	projects, err := s.store.Projects()
	if err != nil {
		return nil, err
	}
	projByID := make(map[string]core.Project, len(projects))
	for _, p := range projects {
		projByID[p.ID] = p
	}
	type branchInfo struct {
		base   string
		merged map[string]bool
	}
	cache := make(map[string]branchInfo)
	out := make(map[string]bool)
	for _, sess := range sessions {
		if sess.ArchivedAt != 0 || sess.Branch == "" || sess.ProjectID == "" {
			continue
		}
		p, ok := projByID[sess.ProjectID]
		if !ok || p.Path == "" {
			continue
		}
		info, cached := cache[p.ID]
		if !cached {
			base, merged, err := git.MergedBranches(p.Path)
			if err != nil {
				cache[p.ID] = branchInfo{}
				continue
			}
			info = branchInfo{base: base, merged: merged}
			cache[p.ID] = info
		}
		if info.merged == nil || sess.Branch == info.base {
			continue
		}
		if tip, err := git.Tip(p.Path, sess.Branch); err == nil {
			out[sess.ID] = info.merged[sess.Branch] && tip != sess.BaseCommit
		}
	}
	return out, nil
}

// FinishMerged rechecks the session after the sidebar's read-only merge scan.
func (s *Sessions) FinishMerged(id string) (string, error) {
	op := s.sessionOpLock(id)
	if !op.TryLock() {
		return "busy", nil
	}
	defer op.Unlock()
	v, p, err := s.load(id)
	if err != nil {
		return "", err
	}
	if s.Plugins == nil || !s.Plugins.Enabled(BuiltinWorktreePluginID) || v.ArchivedAt != 0 || v.Branch == "" {
		return "", nil
	}
	if isActiveStatus(v.Status) {
		return "busy", nil
	}
	all, err := s.store.Sessions()
	if err != nil {
		return "", err
	}
	for _, t := range all {
		if t.ParentID == id && t.ArchivedAt == 0 {
			return "blocked", nil // its threads hang under it in the sidebar
		}
	}
	if v.Worktree != filepath.Join(s.worktrees, p.ID, id) || !s.owns(v.Worktree) {
		return "blocked", nil
	}
	s.mu.Lock()
	l := s.liv[id]
	active := s.preps[id] != nil || l != nil && l.exit == nil
	s.mu.Unlock()
	if active {
		return "blocked", nil
	}
	c := s.chat(id)
	if !c.open.TryLock() {
		return "busy", nil
	}
	defer c.open.Unlock()
	c.mu.Lock()
	busy, conv, done := c.busy || len(c.queue) > 0 || c.opening != nil, c.conv, c.done
	c.mu.Unlock()
	if busy {
		return "busy", nil
	}
	if !git.RemoveIntegratedCopy(p.Path, v.Worktree, v.Branch, v.BaseCommit) {
		return "blocked", nil
	}
	if conv != nil {
		_ = conv.Stop()
		<-done
	}
	s.drop(id)
	if err = s.store.ArchiveCopy(id, p.Path, now()); err != nil {
		return "", err
	}
	if v.ParentID != "" {
		s.moveThread(v.ParentID, id, "", taskMerged)
	}
	if git.Branch(p.Path) == "main" {
		return "main", nil
	}
	return "home", nil
}
