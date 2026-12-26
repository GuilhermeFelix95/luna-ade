package git

import (
	"fmt"
	"strings"

	"luna/internal/core"
)

// Branches returns the current branch (empty if detached) and all local branches.
func Branches(dir string) (string, []string, error) {
	out, err := runRead(dir, "for-each-ref", "--format=%(refname:short)", "refs/heads/")
	if err != nil {
		return "", nil, err
	}
	var list []string
	for _, line := range strings.Split(out, "\n") {
		if name := strings.TrimSpace(line); name != "" {
			list = append(list, name)
		}
	}
	return Branch(dir), list, nil
}

// CheckoutBranch switches to an existing local branch or creates a new one.
// It refuses when there are uncommitted changes.
func CheckoutBranch(dir, name string, create bool) error {
	name = strings.TrimSpace(name)
	if name == "" || strings.HasPrefix(name, "-") {
		return fmt.Errorf("%w: nome de branch inválido", core.ErrGit)
	}
	if _, err := run(dir, "check-ref-format", "--branch", name); err != nil {
		return fmt.Errorf("%w: nome de branch inválido", core.ErrGit)
	}
	if _, err := run(dir, "rev-parse", "--verify", "--quiet", "HEAD"); err != nil {
		return fmt.Errorf("%w: no_commits", core.ErrNoCommits)
	}
	dirty, err := Dirty(dir)
	if err != nil {
		return err
	}
	if len(dirty) > 0 {
		return core.ErrDirty
	}
	if create {
		_, err = run(dir, "checkout", "-b", name)
		return err
	}
	_, err = run(dir, "checkout", name)
	return err
}

// RenameBranch renames a local branch (or the current branch when oldName is empty).
func RenameBranch(dir, oldName, newName string) error {
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if newName == "" || strings.HasPrefix(newName, "-") {
		return fmt.Errorf("%w: nome de branch inválido", core.ErrGit)
	}
	if _, err := run(dir, "check-ref-format", "--branch", newName); err != nil {
		return fmt.Errorf("%w: nome de branch inválido", core.ErrGit)
	}
	if oldName != "" && oldName == newName {
		return nil
	}
	if oldName != "" {
		_, err := run(dir, "branch", "-m", oldName, newName)
		return err
	}
	_, err := run(dir, "branch", "-m", newName)
	return err
}

// WorktreeInfo describes one worktree reported by `git worktree list --porcelain`.
type WorktreeInfo struct {
	Path     string `json:"path"`
	Head     string `json:"head"`
	Branch   string `json:"branch"`
	Detached bool   `json:"detached"`
	Bare     bool   `json:"bare"`
}

// Worktrees returns every worktree of the repository containing dir.
func Worktrees(dir string) ([]WorktreeInfo, error) {
	out, err := runRead(dir, "worktree", "list", "--porcelain")
	if err != nil {
		return nil, err
	}
	return parseWorktrees(out), nil
}

func parseWorktrees(out string) []WorktreeInfo {
	var list []WorktreeInfo
	var cur *WorktreeInfo
	flush := func() {
		if cur != nil && cur.Path != "" {
			list = append(list, *cur)
		}
		cur = nil
	}
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			flush()
			continue
		}
		switch {
		case strings.HasPrefix(line, "worktree "):
			flush()
			cur = &WorktreeInfo{Path: strings.TrimPrefix(line, "worktree ")}
		case cur == nil:
			continue
		case strings.HasPrefix(line, "HEAD "):
			cur.Head = strings.TrimPrefix(line, "HEAD ")
		case strings.HasPrefix(line, "branch "):
			ref := strings.TrimPrefix(line, "branch ")
			cur.Branch = strings.TrimPrefix(ref, "refs/heads/")
		case line == "detached":
			cur.Detached = true
		case line == "bare":
			cur.Bare = true
		}
	}
	flush()
	return list
}

// MergedBranches returns the target base branch (main, master, or current branch/HEAD)
// and the set of local branches whose tip is already reachable from it.
func MergedBranches(dir string) (string, map[string]bool, error) {
	base := ""
	for _, candidate := range []string{"main", "master"} {
		if _, err := run(dir, "show-ref", "--verify", "--quiet", "refs/heads/"+candidate); err == nil {
			base = candidate
			break
		}
	}
	if base == "" {
		if cur := Branch(dir); cur != "" {
			base = cur
		} else {
			base = "HEAD"
		}
	}
	out, err := runRead(dir, "branch", "--merged", base, "--format=%(refname:short)")
	if err != nil {
		return "", nil, err
	}
	merged := make(map[string]bool)
	for _, line := range strings.Split(out, "\n") {
		if name := strings.TrimSpace(line); name != "" {
			merged[name] = true
		}
	}
	return base, merged, nil
}

// RemoveIntegratedCopy never forces removal, even after the preflight checks.
func RemoveIntegratedCopy(repo, path, branch, base string) bool {
	if base == "" || branch == "" || branch == "main" || branch == "master" || Branch(path) != branch {
		return false
	}
	tip, err := Tip(repo, branch)
	if err != nil || tip == base {
		return false
	}
	head, err := Head(path)
	if err != nil || head != tip {
		return false
	}
	target := "refs/heads/main"
	if _, err = Tip(repo, "main"); err != nil {
		target = "refs/heads/master"
	}
	if _, err = run(repo, "merge-base", "--is-ancestor", tip, target); err != nil {
		return false
	}
	dirty, err := runRead(path, "status", "--porcelain", "--ignored", "--untracked-files=normal", "--ignore-submodules=none")
	if err != nil || dirty != "" {
		return false
	}
	_, err = run(repo, "worktree", "remove", "--", path)
	return err == nil
}
