package git

import (
	"bytes"
	"context"
	"fmt"
	"net/url"
	"os/exec"
	"slices"
	"strings"
	"time"

	"luna/internal/core"
)

// Network commands and repository hooks may take longer than local ones.
const slow = 5 * time.Minute

// long runs a command that may fail for reasons the user must read, wherever
// git or a hook printed them.
func long(dir string, env []string, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), slow)
	defer cancel()
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir, cmd.Env = dir, append(environ(), env...)
	// A hook may leave a child holding the pipes open.
	cmd.WaitDelay = 5 * time.Second
	var out, errOut bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errOut
	if err := cmd.Run(); err != nil {
		reason := strings.TrimSpace(errOut.String() + "\n" + out.String())
		return "", fmt.Errorf("%w: %s", core.ErrGit, reason)
	}
	return strings.TrimSpace(out.String()), nil
}

func paths(out string) []string {
	return slices.DeleteFunc(strings.Split(out, "\x00"), func(p string) bool { return p == "" })
}

// Dirty lists the files whose content or index differs from HEAD.
func Dirty(dir string) (map[string]bool, error) {
	changed, err := run(dir, "diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", "HEAD", "--")
	if err != nil {
		return nil, err
	}
	staged, err := run(dir, "diff", "--cached", "--name-only", "-z", "--no-renames", "--no-ext-diff", "HEAD", "--")
	if err != nil {
		return nil, err
	}
	untracked, err := run(dir, "ls-files", "-z", "--others", "--exclude-standard")
	if err != nil {
		return nil, err
	}
	dirty := map[string]bool{}
	for _, p := range slices.Concat(paths(changed), paths(staged), paths(untracked)) {
		dirty[p] = true
	}
	return dirty, nil
}

// Committed lists the files that differ between two commits.
func Committed(dir, base, head string) ([]string, error) {
	out, err := run(dir, "diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", base, head, "--")
	return paths(out), err
}

// Branch returns the checked out branch, empty when detached.
func Branch(dir string) string {
	name, _ := run(dir, "symbolic-ref", "--quiet", "--short", "HEAD")
	return name
}

// Tip returns the commit of a local branch.
func Tip(dir, branch string) (string, error) {
	return run(dir, "rev-parse", "--verify", "--quiet", "refs/heads/"+branch)
}

// Outgoing lists, newest first, the commits of head after base on no remote.
func Outgoing(dir, base, head string) ([]string, error) {
	out, err := run(dir, "log", "--no-decorate", "--no-show-signature", "--format=%h %s", base+".."+head, "--not", "--remotes", "--")
	if out == "" {
		return nil, err
	}
	return strings.Split(out, "\n"), err
}

// Commit commits the current content of files, and nothing else.
func Commit(dir, message string, files []string) error {
	if _, err := run(dir, "var", "GIT_AUTHOR_IDENT"); err != nil {
		return core.ErrNoIdentity
	}
	// Index equal to HEAD first, so that removed files are still known to it.
	if _, err := run(dir, append([]string{literal, "reset", "--quiet", "HEAD", "--"}, files...)...); err != nil {
		return err
	}
	if _, err := run(dir, append([]string{literal, "add", "-A", "--"}, files...)...); err != nil {
		return err
	}
	_, err := long(dir, nil, "git", append([]string{literal, "commit", "--quiet", "-m", message, "--"}, files...)...)
	return err
}

// Remote returns "origin", or the only remote.
func Remote(dir string) (string, error) {
	out, err := run(dir, "remote")
	if err != nil {
		return "", err
	}
	names := strings.Fields(out)
	switch {
	case slices.Contains(names, "origin"):
		return "origin", nil
	case len(names) == 1:
		return names[0], nil
	}
	return "", core.ErrNoRemote
}

// PushURL returns where a push to the remote goes, without credentials.
func PushURL(dir, remote string) (string, error) {
	out, err := run(dir, "remote", "get-url", "--push", "--all", "--", remote)
	if err != nil {
		return "", err
	}
	urls := strings.Split(out, "\n")
	for i, raw := range urls {
		if u, err := url.Parse(raw); err == nil && u.Host != "" {
			u.User = nil
			urls[i] = u.String()
		}
	}
	return strings.Join(urls, ", "), nil
}

// OnRemote reports whether the remote branch, as last seen, is at head.
func OnRemote(dir, remote, branch, head string) bool {
	at, err := run(dir, "rev-parse", "--verify", "--quiet", "refs/remotes/"+remote+"/"+branch)
	return err == nil && at == head
}

// Push sends the commit to the remote branch. It never forces.
func Push(dir, remote, head, branch string) error {
	_, err := long(dir, nil, "git", "push", "--quiet", "--", remote, head+":refs/heads/"+branch)
	return err
}

// GitHubCLI returns the path of gh when it is installed and logged in.
func GitHubCLI() (string, bool) {
	path, err := exec.LookPath("gh")
	if err != nil {
		return "", false
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	// Reads only the local login; the token it prints is discarded.
	return path, exec.CommandContext(ctx, path, "auth", "token").Run() == nil
}

// CreatePR opens a pull request for a pushed branch and returns its URL.
func CreatePR(gh, dir, branch, title, body string) (string, error) {
	out, err := long(dir, []string{"GH_PROMPT_DISABLED=1"}, gh,
		"pr", "create", "--head="+branch, "--title="+title, "--body="+body)
	if err != nil {
		return "", err
	}
	lines := strings.Split(out, "\n")
	return lines[len(lines)-1], nil
}
