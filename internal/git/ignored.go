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
	_, files, err := IgnoredEntries(dir)
	if err != nil {
		return nil, err
	}
	return files, nil
}

// IgnoredEntries returns ignored directories (without trailing slash) and
// ignored files in dir, as reported by git. Outside a git repository both are nil.
func IgnoredEntries(dir string) (dirs, files []string, err error) {
	if _, err := Root(dir); err != nil {
		return nil, nil, nil
	}
	out, err := runRawRead(dir, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory")
	if err != nil {
		return nil, nil, err
	}
	for _, p := range strings.Split(out, "\x00") {
		if p == "" {
			continue
		}
		if strings.HasSuffix(p, "/") {
			dirs = append(dirs, strings.TrimSuffix(p, "/"))
		} else {
			files = append(files, p)
		}
	}
	return dirs, files, nil
}
