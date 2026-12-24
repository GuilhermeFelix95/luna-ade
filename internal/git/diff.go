package git

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"slices"
	"strings"

	"luna/internal/core"
)

// Change is a file that differs from the base commit.
type Change struct {
	Path   string
	Status string // M, A or D
}

// Every path is taken literally: names come from the agent.
const literal = "--literal-pathspecs"

// Changes lists what differs between base and the files of the worktree,
// untracked ones included, ordered by path.
func Changes(dir, base string) ([]Change, error) {
	tracked, err := run(dir, "diff", "--name-status", "-z", "--no-renames", "--no-ext-diff", base, "--")
	if err != nil {
		return nil, err
	}
	untracked, err := run(dir, "ls-files", "-z", "--others", "--exclude-standard")
	if err != nil {
		return nil, err
	}
	found := map[string]string{}
	fields := strings.Split(tracked, "\x00")
	for i := 0; i+1 < len(fields); i += 2 {
		status := fields[i]
		if status != "A" && status != "D" {
			status = "M"
		}
		found[fields[i+1]] = status
	}
	for _, path := range strings.Split(untracked, "\x00") {
		if path == "" {
			continue
		}
		// Removed from the index but still there: it changed, it is not gone.
		if _, ok := found[path]; ok {
			found[path] = "M"
		} else {
			found[path] = "A"
		}
	}
	changes := make([]Change, 0, len(found))
	for path, status := range found {
		changes = append(changes, Change{path, status})
	}
	slices.SortFunc(changes, func(a, b Change) int { return strings.Compare(a.Path, b.Path) })
	return changes, nil
}

// InCommit reports whether commit has the file.
func InCommit(dir, commit, path string) bool {
	out, err := run(dir, literal, "ls-tree", "--name-only", commit, "--", path)
	return err == nil && out != ""
}

type capped struct {
	bytes.Buffer
	max       int
	truncated bool
}

func (c *capped) Write(p []byte) (int, error) {
	if room := c.max - c.Len(); len(p) > room {
		c.truncated = true
		c.Buffer.Write(p[:max(room, 0)])
	} else {
		c.Buffer.Write(p)
	}
	return len(p), nil
}

// Diff returns the unified diff of one file against base, up to limit bytes.
func Diff(dir, base, path string, limit int) (text string, truncated bool, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	options := []string{literal, "-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"}
	args := append(slices.Clone(options), base, "--", path)
	// git does not diff untracked files against a commit.
	if tracked, _ := run(dir, literal, "ls-files", "-z", "--", path); tracked == "" && !InCommit(dir, base, path) {
		args = append(options, "--no-index", "--", "/dev/null", path)
	}
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir, cmd.Env = dir, environ()
	out, errOut := &capped{max: limit}, &capped{max: 2048}
	cmd.Stdout, cmd.Stderr = out, errOut
	var exit *exec.ExitError
	// --no-index exits with 1 when the files differ.
	if err := cmd.Run(); err != nil && !(errors.As(err, &exit) && exit.ExitCode() == 1 && out.Len() > 0) {
		return "", false, fmt.Errorf("%w: git diff: %s", core.ErrGit, strings.TrimSpace(errOut.String()))
	}
	return out.String(), out.truncated, nil
}

// Stage puts the file's current content, or its removal, in the index.
func Stage(dir, path string) error {
	_, err := run(dir, literal, "add", "-A", "--", path)
	return err
}

// Restore brings the file back to what it is in commit, index included.
func Restore(dir, commit, path string) error {
	_, err := run(dir, literal, "checkout", "--quiet", commit, "--", path)
	return err
}

// Forget removes the file from the index, keeping it on disk.
func Forget(dir, path string) error {
	_, err := run(dir, literal, "rm", "--quiet", "--cached", "--force", "--ignore-unmatch", "--", path)
	return err
}
