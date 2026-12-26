package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"luna/internal/git"
)

const maxFileBytes = 2 << 20

// Workspace confines file tools to a directory. Close after all turns finish.
type Workspace struct {
	dir  string
	root *os.Root
	mu   sync.Mutex
}

func OpenWorkspace(dir string) (*Workspace, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	return &Workspace{dir: dir, root: root}, nil
}
func (w *Workspace) Close() error { return w.root.Close() }
func (w *Workspace) Tools() []Tool {
	return []Tool{
		{Name: "read_file", Description: "Read a UTF-8 file in the workspace, one page at a time: up to 2000 lines or 50 KiB. Use offset (first line, from 1) and limit (lines) to read other parts.", Schema: json.RawMessage(`{"type":"object","properties":{"path":{"type":"string"},"offset":{"type":"integer","minimum":1},"limit":{"type":"integer","minimum":1}},"required":["path"],"additionalProperties":false}`), Run: w.read},
		{Name: "list_files", Description: "List files beneath a workspace directory.", Schema: json.RawMessage(`{"type":"object","properties":{"path":{"type":"string"}},"additionalProperties":false}`), Run: w.list},
		{Name: "search_files", Description: "Search for literal text in workspace files.", Schema: json.RawMessage(`{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}`), Run: w.search},
		{Name: "edit_file", Description: "Replace exactly one occurrence of text in a workspace file.", Schema: json.RawMessage(`{"type":"object","properties":{"path":{"type":"string"},"old_text":{"type":"string"},"new_text":{"type":"string"}},"required":["path","old_text","new_text"],"additionalProperties":false}`), Run: w.edit, RequiresApproval: true},
		{Name: "write_file", Description: "Replace a UTF-8 file in the workspace.", Schema: json.RawMessage(`{"type":"object","properties":{"path":{"type":"string"},"content":{"type":"string"}},"required":["path","content"],"additionalProperties":false}`), Run: w.write, RequiresApproval: true},
	}
}

const (
	pageLines = 2000
	pageBytes = 50 << 10
)

// read returns a page of the file, so a large one does not fill the context.
func (w *Workspace) read(ctx context.Context, input json.RawMessage) (string, error) {
	var args struct {
		Path   string `json:"path"`
		Offset int    `json:"offset"`
		Limit  int    `json:"limit"`
	}
	if err := json.Unmarshal(input, &args); err != nil || args.Path == "" {
		return "", errors.New("path required")
	}
	data, err := w.load(ctx, args.Path)
	if err != nil {
		return "", err
	}
	return page(data, args.Offset, args.Limit)
}

// page keeps the text untouched, so it can be matched by edit_file, and says
// where to continue.
func page(data string, offset, limit int) (string, error) {
	lines := strings.SplitAfter(data, "\n")
	if last := len(lines) - 1; lines[last] == "" {
		lines = lines[:last]
	}
	offset = max(offset, 1)
	if offset > 1 && offset > len(lines) {
		return "", fmt.Errorf("offset beyond the end: the file has %d lines", len(lines))
	}
	if limit <= 0 || limit > pageLines {
		limit = pageLines
	}
	var out strings.Builder
	next := offset - 1
	for next < len(lines) && next-offset+1 < limit && out.Len()+len(lines[next]) <= pageBytes {
		out.WriteString(lines[next])
		next++
	}
	if next == offset-1 && next < len(lines) { // one line larger than a page
		out.WriteString(strings.ToValidUTF8(lines[next][:pageBytes], ""))
		out.WriteString("\n[linha cortada]\n")
		next++
	}
	if offset > 1 || next < len(lines) {
		fmt.Fprintf(&out, "\n[linhas %d-%d de %d", offset, next, len(lines))
		if next < len(lines) {
			fmt.Fprintf(&out, "; continue com offset=%d", next+1)
		}
		out.WriteString("]")
	}
	return out.String(), nil
}

// load reads a whole regular file within the size limit.
func (w *Workspace) load(ctx context.Context, path string) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	f, err := w.root.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return "", errors.New("not a regular file")
	}
	data, err := io.ReadAll(io.LimitReader(f, maxFileBytes+1))
	if err != nil {
		return "", err
	}
	if len(data) > maxFileBytes {
		return "", errors.New("file exceeds size limit")
	}
	return string(data), nil
}
func (w *Workspace) write(ctx context.Context, input json.RawMessage) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	var args struct {
		Path    string  `json:"path"`
		Content *string `json:"content"`
	}
	if err := json.Unmarshal(input, &args); err != nil || args.Path == "" || args.Content == nil {
		return "", errors.New("path and content required")
	}
	if len(*args.Content) > maxFileBytes {
		return "", errors.New("file exceeds size limit")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	info, err := w.root.Stat(args.Path)
	if err == nil && !info.Mode().IsRegular() {
		return "", errors.New("not a regular file")
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	if err := w.root.MkdirAll(filepath.Dir(args.Path), 0777); err != nil {
		return "", err
	}
	// The umask applies, as for any other program of the user.
	if err := w.root.WriteFile(args.Path, []byte(*args.Content), 0666); err != nil {
		return "", err
	}
	return "File written", nil
}

// list returns bounded entries; it never traverses symbolic links.
func (w *Workspace) list(ctx context.Context, input json.RawMessage) (string, error) {
	var args struct {
		Path string `json:"path"`
	}
	if err := json.Unmarshal(input, &args); err != nil {
		return "", err
	}
	if args.Path == "" {
		args.Path = "."
	}
	dir, err := w.root.Open(args.Path)
	if err != nil {
		return "", err
	}
	defer dir.Close()
	entries, err := dir.ReadDir(1001)
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	truncated := len(entries) > 1000
	if truncated {
		entries = entries[:1000]
	}
	slices.SortFunc(entries, func(a, b fs.DirEntry) int {
		return strings.Compare(a.Name(), b.Name())
	})
	var out strings.Builder
	for _, e := range entries {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		out.WriteString(e.Name())
		if e.IsDir() {
			out.WriteByte('/')
		}
		out.WriteByte('\n')
	}
	if truncated {
		out.WriteString("… resultados truncados\n")
	}
	return out.String(), nil
}

func (w *Workspace) ignoredSets() (map[string]bool, map[string]bool) {
	igDirs := map[string]bool{}
	igFiles := map[string]bool{}
	if dirs, files, err := git.IgnoredEntries(w.dir); err == nil && (len(dirs) > 0 || len(files) > 0) {
		for _, d := range dirs {
			igDirs[d] = true
		}
		for _, f := range files {
			igFiles[f] = true
		}
		return igDirs, igFiles
	}
	// Fallback outside git repos: respect simple entries in root .gitignore.
	if data, err := w.root.ReadFile(".gitignore"); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, "!") {
				continue
			}
			line = strings.TrimPrefix(line, "/")
			if strings.HasSuffix(line, "/") {
				igDirs[strings.TrimSuffix(line, "/")] = true
			} else {
				igDirs[line] = true
				igFiles[line] = true
			}
		}
	}
	return igDirs, igFiles
}

func (w *Workspace) search(ctx context.Context, input json.RawMessage) (string, error) {
	var args struct {
		Query string `json:"query"`
	}
	if err := json.Unmarshal(input, &args); err != nil || args.Query == "" || len(args.Query) > 4096 {
		return "", errors.New("query required")
	}
	igDirs, igFiles := w.ignoredSets()
	var out strings.Builder
	matches := 0
	visited := 0
	var truncReason string
	err := fs.WalkDir(w.root.FS(), ".", func(path string, d fs.DirEntry, walkErr error) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if walkErr != nil {
			return nil
		}
		if d.IsDir() {
			if path != "." && (d.Name() == ".git" || d.Name() == "node_modules" || igDirs[path] || igDirs[d.Name()]) {
				return fs.SkipDir
			}
			return nil
		}
		if igFiles[path] || igFiles[d.Name()] {
			return nil
		}
		visited++
		if visited > 10000 {
			truncReason = "\n[busca truncada: limite de 10000 arquivos atingido]\n"
			return fs.SkipAll
		}
		if d.Type()&fs.ModeType != 0 {
			return nil
		}
		f, err := w.root.Open(path)
		if err != nil {
			return nil
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() || info.Size() > maxFileBytes {
			return nil
		}
		data, err := io.ReadAll(io.LimitReader(f, maxFileBytes+1))
		if err != nil || len(data) > maxFileBytes || bytes.IndexByte(data, 0) >= 0 {
			return nil
		}
		if !bytes.Contains(data, []byte(args.Query)) {
			return nil
		}
		for n, line := range strings.Split(string(data), "\n") {
			if strings.Contains(line, args.Query) {
				if len(line) > 2000 {
					line = strings.ToValidUTF8(line[:2000], "")
				}
				fmt.Fprintf(&out, "%s:%d: %s\n", path, n+1, line)
				matches++
				if matches >= 200 || out.Len() >= 128*1024 {
					truncReason = "\n[resultados truncados: limite de 200 ocorrências ou 128 KiB atingido]\n"
					return fs.SkipAll
				}
			}
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	if truncReason != "" {
		out.WriteString(truncReason)
	}
	return out.String(), nil
}

// edit holds the workspace lock across the read and write, preventing sibling
// agents from overwriting each other's edits based on the same stale content.
func (w *Workspace) edit(ctx context.Context, input json.RawMessage) (string, error) {
	var args struct {
		Path string  `json:"path"`
		Old  *string `json:"old_text"`
		New  *string `json:"new_text"`
	}
	if err := json.Unmarshal(input, &args); err != nil || args.Path == "" || args.Old == nil || args.New == nil || *args.Old == "" {
		return "", errors.New("path, old_text and new_text required")
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	data, err := w.load(ctx, args.Path)
	if err != nil {
		return "", err
	}
	if strings.Count(data, *args.Old) != 1 {
		return "", errors.New("old_text must match exactly once")
	}
	updated := strings.Replace(data, *args.Old, *args.New, 1)
	if len(updated) > maxFileBytes {
		return "", errors.New("file exceeds size limit")
	}
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if err := w.root.WriteFile(args.Path, []byte(updated), 0666); err != nil {
		return "", err
	}
	return "File edited", nil
}
