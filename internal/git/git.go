// Package git runs the system git binary. Arguments are never passed through a
// shell.
package git

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"

	"luna/internal/core"
)

const timeout = 60 * time.Second

// run executes git in dir and returns its trimmed output.
func run(dir string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = dir
	cmd.Env = environ()
	var out, errOut bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errOut
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("%w: git %s: %s", core.ErrGit, args[0], strings.TrimSpace(errOut.String()))
	}
	return strings.TrimSpace(out.String()), nil
}

// environ drops variables that would point git at another repository, as
// happens when Luna itself is started from a git hook.
func environ() []string {
	env := []string{"GIT_TERMINAL_PROMPT=0"}
	for _, v := range os.Environ() {
		if !strings.HasPrefix(v, "GIT_DIR=") && !strings.HasPrefix(v, "GIT_WORK_TREE=") &&
			!strings.HasPrefix(v, "GIT_INDEX_FILE=") {
			env = append(env, v)
		}
	}
	return env
}

// Root returns the top folder of the repository containing dir.
func Root(dir string) (string, error) {
	root, err := run(dir, "rev-parse", "--show-toplevel")
	if err != nil {
		return "", fmt.Errorf("%w: not a repository", core.ErrGit)
	}
	return root, nil
}

// Head returns the current commit.
func Head(dir string) (string, error) {
	head, err := run(dir, "rev-parse", "--verify", "--quiet", "HEAD^{commit}")
	if err != nil {
		return "", core.ErrNoCommits
	}
	return head, nil
}

// AddWorktree checks out a new branch, starting at base, into path.
func AddWorktree(repo, path, branch, base string) error {
	_, err := run(repo, "worktree", "add", "--quiet", "-b", branch, "--", path, base)
	return err
}

// RemoveWorktree deletes the worktree, including uncommitted files.
func RemoveWorktree(repo, path string) error {
	if _, err := os.Stat(path); os.IsNotExist(err) {
		_, err = run(repo, "worktree", "prune")
		return err
	}
	_, err := run(repo, "worktree", "remove", "--force", "--", path)
	return err
}

// DeleteBranch removes the branch even if unmerged. A missing branch is fine.
func DeleteBranch(repo, branch string) error {
	if _, err := run(repo, "rev-parse", "--verify", "--quiet", "refs/heads/"+branch); err != nil {
		return nil
	}
	_, err := run(repo, "branch", "--quiet", "-D", "--", branch)
	return err
}

// Uncommitted counts changed and untracked files.
func Uncommitted(dir string) (int, error) {
	out, err := run(dir, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames")
	if err != nil {
		return 0, err
	}
	return strings.Count(out, "\x00"), nil
}

// Unpushed counts commits of branch made after base and not on any remote.
// A missing branch has nothing unpushed.
func Unpushed(repo, base, branch string) (int, error) {
	if _, err := run(repo, "rev-parse", "--verify", "--quiet", "refs/heads/"+branch); err != nil {
		return 0, nil
	}
	out, err := run(repo, "rev-list", "--count", base+"..refs/heads/"+branch, "--not", "--remotes")
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(out)
}
