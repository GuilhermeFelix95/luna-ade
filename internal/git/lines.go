package git

import (
	"bytes"
	"io"
	"os"
	"strconv"
	"strings"
)

// Count is how many lines a file gained and lost.
type Count struct{ Added, Removed int }

// Untracked files are read to be counted: past this size they count as zero.
const maxCounted = 1 << 20

// Lines counts the lines of each change against base. Binary files count zero.
func Lines(t Tree, base string, changes []Change) (map[string]Count, error) {
	out, err := t.runRawRead(append([]string{"diff", "--numstat", "-z", "--no-renames", "--no-ext-diff", "--no-textconv"}, against(base)...)...)
	if err != nil {
		return nil, err
	}
	counts := map[string]Count{}
	for _, record := range strings.Split(out, "\x00") {
		fields := strings.SplitN(record, "\t", 3)
		if len(fields) != 3 {
			continue
		}
		added, _ := strconv.Atoi(fields[0]) // "-" for binary files
		removed, _ := strconv.Atoi(fields[1])
		counts[fields[2]] = Count{added, removed}
	}
	// git does not count what it does not track.
	root, err := os.OpenRoot(t.Dir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	for _, c := range changes {
		if _, ok := counts[c.Path]; !ok && c.Status != "D" {
			counts[c.Path] = Count{Added: countLines(root, c.Path)}
		}
	}
	return counts, nil
}

// countLines reads a regular text file inside root; anything else is zero.
func countLines(root *os.Root, path string) int {
	info, err := root.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxCounted {
		return 0
	}
	file, err := root.Open(path)
	if err != nil {
		return 0
	}
	defer func() { _ = file.Close() }()
	data, err := io.ReadAll(io.LimitReader(file, maxCounted))
	if err != nil || bytes.IndexByte(data, 0) >= 0 {
		return 0
	}
	lines := bytes.Count(data, []byte("\n"))
	if len(data) > 0 && data[len(data)-1] != '\n' {
		lines++
	}
	return lines
}
