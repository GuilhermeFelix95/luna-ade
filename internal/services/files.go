package services

import (
	"bytes"
	"cmp"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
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
	Name      string `json:"name"`
	Path      string `json:"path"`
	Dir       bool   `json:"dir"`
	Ignored   bool   `json:"ignored"`
	Truncated bool   `json:"truncated,omitempty"`
}

// FileContent is a file as the tab shows it. Kind is "text", "image" (Data is a
// data URL), "binary" (too big or not text) or "gone". Print identifies the
// text read, so that saving over a change made meanwhile is refused.
type FileContent struct {
	Kind  string `json:"kind"`
	Text  string `json:"text"`
	Data  string `json:"data"`
	Print string `json:"print"`
}

// folder opens the folder of a session or, for one not started yet, of the
// project whose id is given.
func (s *Sessions) folder(id string) (core.Session, *os.Root, error) {
	v, p, err := s.load(id)
	switch {
	case errors.Is(err, core.ErrNotFound):
		if p, err = s.store.Project(id); err == nil {
			v = core.Session{ProjectID: p.ID, Worktree: p.Path}
		}
	case err == nil:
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
	if len(entries) > maxEntries {
		entries = entries[:maxEntries]
		entries[len(entries)-1].Truncated = true
	}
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
	return FileContent{Kind: "text", Text: string(data), Print: textPrint(data)}, nil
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

func textPrint(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// SaveFile writes what the user edited and returns the new print. print is the
// one of the content the edit started from, empty for a file that is gone: if
// the disk has something else by now, nothing is written.
func (s *Sessions) SaveFile(id, file, text, print string) (string, error) {
	_, root, err := s.folder(id)
	if err != nil {
		return "", err
	}
	defer func() { _ = root.Close() }()
	if !filepath.IsLocal(file) || len(text) > maxImage {
		return "", core.ErrOutsidePath
	}
	target, mode, err := writeTarget(root, file)
	if err != nil {
		return "", saveError(err)
	}
	now := ""
	if mode != 0 {
		data, err := root.ReadFile(target)
		if err != nil {
			return "", saveError(err)
		}
		now = textPrint(data)
	}
	if now != print {
		return "", core.ErrFileChanged
	}
	if err := replace(root, target, []byte(text), mode); err != nil {
		return "", saveError(err)
	}
	return textPrint([]byte(text)), nil
}

// writeTarget follows the symlinks of a file, which may not leave the folder,
// and returns its permissions: zero when there is no file yet.
func writeTarget(root *os.Root, file string) (string, fs.FileMode, error) {
	for range 10 {
		info, err := root.Lstat(file)
		switch {
		case errors.Is(err, fs.ErrNotExist):
			return file, 0, nil
		case err != nil:
			return "", 0, core.ErrOutsidePath
		case info.Mode().IsRegular():
			// A file the user marked read-only stays as it is.
			if info.Mode().Perm()&0o200 == 0 {
				return "", 0, fs.ErrPermission
			}
			return file, info.Mode().Perm(), nil
		case info.Mode()&fs.ModeSymlink == 0:
			return "", 0, core.ErrUnsupported
		}
		link, err := root.Readlink(file)
		if err != nil {
			return "", 0, err
		}
		file = filepath.Join(filepath.Dir(file), link)
		if filepath.IsAbs(link) || !filepath.IsLocal(file) {
			return "", 0, core.ErrOutsidePath
		}
	}
	return "", 0, core.ErrOutsidePath
}

// replace writes beside the file and renames over it: a failure halfway never
// leaves the file cut short.
func replace(root *os.Root, file string, data []byte, mode fs.FileMode) (err error) {
	if err := root.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return err
	}
	temp := filepath.Join(filepath.Dir(file), ".luna-"+rand.Text())
	f, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, cmp.Or(mode, 0o644))
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = root.Remove(temp)
		}
	}()
	_, err = f.Write(data)
	if err == nil && mode != 0 {
		err = f.Chmod(mode) // the umask does not apply to what was there
	}
	err = errors.Join(err, f.Sync(), f.Close())
	if err != nil {
		return err
	}
	return root.Rename(temp, file)
}

func saveError(err error) error {
	if errors.Is(err, fs.ErrPermission) {
		return core.ErrNoPermission
	}
	return err
}
