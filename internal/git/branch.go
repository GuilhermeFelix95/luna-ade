package git

import (
	"fmt"
	"strings"

	"luna/internal/core"
)

// Branches returns the current branch (empty if detached) and all local branches.
func Branches(dir string) (string, []string, error) {
	out, err := run(dir, "for-each-ref", "--format=%(refname:short)", "refs/heads/")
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
