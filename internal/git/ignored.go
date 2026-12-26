package git

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"

	"luna/internal/core"
)

// Ignored returns which of the paths, relative to dir, the .gitignore rules
// cover. A folder outside any repository ignores nothing.
func Ignored(dir string, paths []string) (map[string]bool, error) {
	ignored := map[string]bool{}
	if _, err := Root(dir); err != nil || len(paths) == 0 {
		return ignored, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", "check-ignore", "-z", "--stdin")
	cmd.Dir, cmd.Env = dir, readEnviron()
	cmd.Stdin = strings.NewReader(strings.Join(paths, "\x00") + "\x00")
	var out bytes.Buffer
	cmd.Stdout = &out
	// It exits with 1 when nothing is ignored.
	var exit *exec.ExitError
	if err := cmd.Run(); err != nil && (!errors.As(err, &exit) || exit.ExitCode() != 1) {
		return nil, fmt.Errorf("%w: git check-ignore", core.ErrGit)
	}
	for _, p := range strings.Split(out.String(), "\x00") {
		if p != "" {
			ignored[p] = true
		}
	}
	return ignored, nil
}

// IgnoredFiles lists the files git leaves out of dir. A folder ignored as a
// whole, such as node_modules, is not opened.
func IgnoredFiles(dir string) ([]string, error) {
	if _, err := Root(dir); err != nil {
		return nil, nil
	}
	out, err := runRawRead(dir, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory")
	if err != nil {
		return nil, err
	}
	var files []string
	for _, p := range strings.Split(out, "\x00") {
		if p != "" && !strings.HasSuffix(p, "/") {
			files = append(files, p)
		}
	}
	return files, nil
}
