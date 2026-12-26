package git

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"

	"luna/internal/core"
)

// Tree is a folder under review. With Shadow empty it is a git checkout of its
// own; otherwise Shadow is a repository Luna keeps elsewhere, whose index holds
// the folder as the user last decided on it.
type Tree struct{ Dir, Shadow string }

func (t Tree) args(args ...string) []string {
	if t.Shadow == "" {
		return args
	}
	return append([]string{"--git-dir=" + t.Shadow, "--work-tree=" + t.Dir}, args...)
}

func (t Tree) run(args ...string) (string, error)        { return run(t.Dir, t.args(args...)...) }
func (t Tree) runRead(args ...string) (string, error)    { return runRead(t.Dir, t.args(args...)...) }
func (t Tree) runRawRead(args ...string) (string, error) { return runRawRead(t.Dir, t.args(args...)...) }

// Change is a file that differs from the base commit.
type Change struct {
	Path   string
	Status string // M, A or D
}

// Every path is taken literally: names come from the agent.
const literal = "--literal-pathspecs"

// against names the commit to compare with; an empty one means the index.
func against(base string, path ...string) []string {
	args := []string{}
	if base != "" {
		args = append(args, base)
	}
	return append(append(args, "--"), path...)
}

// Changes lists what differs between base and the files of the tree, untracked
// ones included, ordered by path.
func Changes(t Tree, base string) ([]Change, error) {
	tracked, err := t.runRawRead(append([]string{"diff", "--name-status", "-z", "--no-renames", "--no-ext-diff"}, against(base)...)...)
	if err != nil {
		return nil, err
	}
	untracked, err := t.runRawRead("ls-files", "-z", "--others", "--exclude-standard")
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

// ChangesWithLines lists what differs between base and the tree along with line
// counts, running a single `git diff --raw --numstat -z` instead of two separate
// git diff invocations.
func ChangesWithLines(t Tree, base string) ([]Change, map[string]Count, error) {
	rawAndStat, err := t.runRawRead(append([]string{"diff", "--raw", "--numstat", "-z", "--no-renames", "--no-ext-diff", "--no-textconv"}, against(base)...)...)
	if err != nil {
		return nil, nil, err
	}
	untracked, err := t.runRawRead("ls-files", "-z", "--others", "--exclude-standard")
	if err != nil {
		return nil, nil, err
	}
	found := map[string]string{}
	counts := map[string]Count{}
	fields := strings.Split(rawAndStat, "\x00")
	for i := 0; i < len(fields); i++ {
		rec := fields[i]
		if rec == "" {
			continue
		}
		if strings.HasPrefix(rec, ":") {
			// Raw format: ":oldmode newmode oldsha newsha status" followed by NUL-separated path.
			if i+1 >= len(fields) {
				break
			}
			path := fields[i+1]
			i++
			space := strings.LastIndexByte(rec, ' ')
			status := "M"
			if space >= 0 && space+1 < len(rec) {
				st := rec[space+1:]
				if st == "A" || st == "D" {
					status = st
				}
			}
			found[path] = status
			continue
		}
		// Numstat format: "added\tremoved\tpath"
		parts := strings.SplitN(rec, "\t", 3)
		if len(parts) == 3 {
			added, _ := strconv.Atoi(parts[0])
			removed, _ := strconv.Atoi(parts[1])
			counts[parts[2]] = Count{added, removed}
		}
	}
	for _, path := range strings.Split(untracked, "\x00") {
		if path == "" {
			continue
		}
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
	if root, err := os.OpenRoot(t.Dir); err == nil {
		defer func() { _ = root.Close() }()
		for _, c := range changes {
			if _, ok := counts[c.Path]; !ok && c.Status != "D" {
				counts[c.Path] = Count{Added: countLines(root, c.Path)}
			}
		}
	}
	return changes, counts, nil
}
func InBase(t Tree, base, path string) bool {
	args := []string{literal, "ls-files", "--", path}
	if base != "" {
		args = []string{literal, "ls-tree", "--name-only", base, "--", path}
	}
	out, err := t.runRead(args...)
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
func Diff(t Tree, base, path string, limit int) (text string, truncated bool, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	options := []string{literal, "-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"}
	args := append(slices.Clone(options), against(base, path)...)
	// git does not diff untracked files against a commit.
	if tracked, _ := t.runRawRead(literal, "ls-files", "-z", "--", path); tracked == "" && !InBase(t, base, path) {
		args = append(options, "--no-index", "--", "/dev/null", path)
	}
	cmd := exec.CommandContext(ctx, "git", t.args(args...)...)
	cmd.Dir, cmd.Env = t.Dir, readEnviron()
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
func Stage(t Tree, path string) error {
	_, err := t.run(literal, "add", "-A", "--", path)
	return err
}

// Restore brings the file back to what it is in base, index included.
func Restore(t Tree, base, path string) error {
	args := []string{literal, "checkout", "--quiet"}
	if base != "" {
		args = append(args, base)
	}
	_, err := t.run(append(args, "--", path)...)
	return err
}

// Forget removes the file from the index, keeping it on disk.
func Forget(t Tree, path string) error {
	_, err := t.run(literal, "rm", "--quiet", "--cached", "--force", "--ignore-unmatch", "--", path)
	return err
}
