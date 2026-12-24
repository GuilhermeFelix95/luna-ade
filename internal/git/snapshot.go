package git

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
)

var errTooBig = errors.New("folder too big to snapshot")

// Fits creates the shadow repository of t and reports whether the files it
// would hold stay within the limits. Ignored files do not count.
func Fits(t Tree, maxFiles int, maxBytes int64) error {
	// Bytes must come back exactly as they were.
	for _, args := range [][]string{{"init", "--quiet"}, {"config", "core.autocrlf", "false"}} {
		if _, err := t.run(args...); err != nil {
			return err
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", t.args("ls-files", "-z", "--others", "--exclude-standard")...)
	cmd.Dir, cmd.Env = t.Dir, environ()
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	names := bufio.NewScanner(out)
	names.Split(splitNUL)
	files, size := 0, int64(0)
	for names.Scan() && files <= maxFiles && size <= maxBytes {
		files++
		if info, err := os.Lstat(filepath.Join(t.Dir, names.Text())); err == nil && info.Mode().IsRegular() {
			size += info.Size()
		}
	}
	if files > maxFiles || size > maxBytes {
		cancel() // no need to list the rest
		_ = cmd.Wait()
		return errTooBig
	}
	return errors.Join(names.Err(), cmd.Wait())
}

// Snapshot puts the folder, if it fits, in the shadow repository's index.
func Snapshot(t Tree, maxFiles int, maxBytes int64) error {
	if err := Fits(t, maxFiles, maxBytes); err != nil {
		return err
	}
	_, err := t.run("add", "-A")
	return err
}

func splitNUL(data []byte, atEOF bool) (int, []byte, error) {
	if i := bytes.IndexByte(data, 0); i >= 0 {
		return i + 1, data[:i], nil
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}
