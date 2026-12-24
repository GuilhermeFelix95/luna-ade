package git

import (
	"bytes"
	"context"
	"errors"
	"os/exec"
	"strings"

	"luna/internal/proctree"
)

// AllowedProtocols is what a plugin may be downloaded over. Tests add "file".
var AllowedProtocols = "https:ssh"

// Plugin runs git for a downloaded plugin: nothing is asked, no hook or monitor
// of the folder runs, and only the allowed protocols are spoken. The error is
// git's own words.
func Plugin(dir string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	args = append([]string{
		"-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "credential.interactive=false",
	}, args...)
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = dir
	cmd.Env = append(environ(),
		"GIT_ALLOW_PROTOCOL="+AllowedProtocols, "GIT_ASKPASS=", "GIT_SSH_COMMAND=ssh -o BatchMode=yes")
	proctree.Contain(cmd)
	var out, errOut bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errOut
	if err := cmd.Run(); err != nil {
		lines := strings.Split(strings.TrimSpace(errOut.String()), "\n")
		if last := lines[len(lines)-1]; last != "" {
			return "", errors.New(last)
		}
		return "", err
	}
	return strings.TrimSpace(out.String()), nil
}
