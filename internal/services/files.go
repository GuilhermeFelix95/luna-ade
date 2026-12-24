package services

import (
	"bytes"
	"cmp"
	"encoding/base64"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"unicode/utf8"

	"luna/internal/core"
	"luna/internal/git"
)

// The "Arquivos" tab: what is in a session's folder. Names come from the UI and
// from the agent, so everything is opened through os.Root, which refuses to
// leave the folder, by ".." or by a symlink.

const (
	maxText    = 1 << 20
	maxImage   = 10 << 20
	maxEntries = 2000
	maxNames   = 500
)

// Entry is one line of the tree. Path is relative to the session's folder.
type Entry struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	Dir     bool   `json:"dir"`
	Ignored bool   `json:"ignored"`
}

// FileContent is a file as the tab shows it. Kind is "text", "image" (Data is a
// data URL), "binary" (too big or not text) or "gone".
type FileContent struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
	Data string `json:"data"`
}

// folder opens the session's folder.
func (s *Sessions) folder(id string) (core.Session, *os.Root, error) {
	v, p, err := s.load(id)
	if err == nil {
		err = s.workdir(v, p)
	}
	if err != nil {
		return v, nil, err
	}
	root, err := os.OpenRoot(v.Worktree)
	return v, root, err
}

// Browse lists one folder, folders first. What git ignores, and .git itself,
// only comes when asked for.
func (s *Sessions) Browse(id, dir string, showIgnored bool) ([]Entry, error) {
	v, root, err := s.folder(id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	dir = cmp.Or(dir, ".")
	if !filepath.IsLocal(dir) {
		return nil, core.ErrOutsidePath
	}
	found, err := fs.ReadDir(root.FS(), path.Clean(dir))
	if err != nil {
		return nil, err
	}
	found = found[:min(len(found), maxEntries)]
	entries := make([]Entry, 0, len(found))
	names := make([]string, 0, len(found))
	for _, f := range found {
		e := Entry{Name: f.Name(), Path: path.Join(dir, f.Name()), Dir: f.IsDir()}
		if f.Type()&fs.ModeSymlink != 0 {
			info, err := root.Stat(e.Path)
			e.Dir = err == nil && info.IsDir()
		}
		entries = append(entries, e)
		if f.Name() != ".git" {
			names = append(names, e.Path)
		}
	}
	ignored, err := git.Ignored(v.Worktree, names)
	if err != nil {
		return nil, err
	}
	for i, e := range entries {
		entries[i].Ignored = e.Name == ".git" || ignored[e.Path]
	}
	if !showIgnored {
		entries = slices.DeleteFunc(entries, func(e Entry) bool { return e.Ignored })
	}
	slices.SortFunc(entries, func(a, b Entry) int {
		if a.Dir != b.Dir {
			if a.Dir {
				return -1
			}
			return 1
		}
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return entries, nil
}

// ReadFile returns a file of the session's folder.
func (s *Sessions) ReadFile(id, file string) (FileContent, error) {
	_, root, err := s.folder(id)
	if err != nil {
		return FileContent{}, err
	}
	defer func() { _ = root.Close() }()
	if !filepath.IsLocal(file) {
		return FileContent{}, core.ErrOutsidePath
	}
	info, err := root.Stat(file)
	if errors.Is(err, fs.ErrNotExist) {
		return FileContent{Kind: "gone"}, nil
	}
	if err != nil {
		return FileContent{}, core.ErrOutsidePath
	}
	// Reading a pipe or a device would never end.
	if !info.Mode().IsRegular() || info.Size() > maxImage {
		return FileContent{Kind: "binary"}, nil
	}
	data, err := root.ReadFile(file)
	if err != nil {
		return FileContent{}, err
	}
	if mime := http.DetectContentType(data); imageTypes[mime] != "" {
		return FileContent{Kind: "image", Data: "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)}, nil
	}
	if len(data) > maxText || bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data) {
		return FileContent{Kind: "binary"}, nil
	}
	return FileContent{Kind: "text", Text: string(data)}, nil
}

// Existing tells which names written in a conversation are files of the
// session's folder: each one found maps to its relative path.
func (s *Sessions) Existing(id string, names []string) (map[string]string, error) {
	v, root, err := s.folder(id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	found := map[string]string{}
	for _, name := range names[:min(len(names), maxNames)] {
		file := name
		if filepath.IsAbs(file) {
			if file, err = filepath.Rel(v.Worktree, file); err != nil {
				continue
			}
		}
		file = filepath.ToSlash(filepath.Clean(file))
		if !filepath.IsLocal(file) {
			continue
		}
		if info, err := root.Stat(file); err == nil && info.Mode().IsRegular() {
			found[name] = file
		}
	}
	return found, nil
}
