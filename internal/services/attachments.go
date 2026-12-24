package services

import (
	"crypto/rand"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"

	"luna/internal/core"
	"luna/internal/drivers"
)

// Files the user attaches to a message are copied under ImageDir, so that
// deleting the session takes them along. Until sent they wait in staging.

const (
	maxAttachment  = 10 << 20
	maxAttachments = 10
	staging        = "staging"
)

var (
	attachmentID   = regexp.MustCompile(`^a[0-9a-f]{16}$`)
	attachmentName = regexp.MustCompile(`^[A-Za-z0-9-]+/a[0-9a-f]{16}$`)
	attachmentMark = regexp.MustCompile(`^(img|arq)[0-9]{1,3}$`)
)

// Keep keeps a copy of a file for a message still being written.
func (s *Sessions) Keep(name string, from io.Reader) (core.Attached, error) {
	if s.ImageDir == "" {
		return core.Attached{}, core.ErrNotFound
	}
	data, err := io.ReadAll(io.LimitReader(from, maxAttachment+1))
	if err != nil {
		return core.Attached{}, err
	}
	if len(data) > maxAttachment {
		return core.Attached{}, core.ErrTooBig
	}
	random := make([]byte, 8)
	if _, err := rand.Read(random); err != nil {
		return core.Attached{}, err
	}
	a := core.Attached{ID: "a" + hex.EncodeToString(random), Name: cleanName(name), Image: isImage(data)}
	dir := filepath.Join(s.ImageDir, staging, a.ID)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return core.Attached{}, err
	}
	return a, os.WriteFile(filepath.Join(dir, a.Name), data, 0o600)
}

// KeepFile copies a file the user picked or dropped.
func (s *Sessions) KeepFile(path string) (core.Attached, error) {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		return core.Attached{}, core.ErrNotFound
	}
	f, err := os.Open(path)
	if err != nil {
		return core.Attached{}, err
	}
	defer func() { _ = f.Close() }()
	return s.Keep(filepath.Base(path), f)
}

// Detach drops a file that will not be sent.
func (s *Sessions) Detach(id string) error {
	if s.ImageDir == "" || !attachmentID.MatchString(id) {
		return nil
	}
	return os.RemoveAll(filepath.Join(s.ImageDir, staging, id))
}

// ClearAttachments drops what an earlier run left waiting.
func (s *Sessions) ClearAttachments() error {
	if s.ImageDir == "" {
		return nil
	}
	return os.RemoveAll(filepath.Join(s.ImageDir, staging))
}

// attached checks what the interface says goes with a message: only what the
// text still marks, with name and kind read from the copy, not from the caller.
func (s *Sessions) attached(session, text string, files []core.Attached) ([]core.Attached, error) {
	var found []core.Attached
	for _, f := range files {
		if !attachmentMark.MatchString(f.Mark) || !strings.Contains(text, "["+f.Mark+"]") {
			continue
		}
		path, err := s.attachmentPath(session, f.ID)
		if err != nil {
			return nil, err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		found = append(found, core.Attached{
			Mark: f.Mark, ID: f.ID, Name: filepath.Base(path), Image: isImage(data),
		})
	}
	if len(found) > maxAttachments {
		return nil, core.ErrTooMany
	}
	return found, nil
}

// attachmentPath finds the copy, already with the session or still waiting.
func (s *Sessions) attachmentPath(session, id string) (string, error) {
	if s.ImageDir == "" || !attachmentID.MatchString(id) {
		return "", core.ErrNotFound
	}
	for _, owner := range []string{session, staging} {
		dir := filepath.Join(s.ImageDir, owner, id)
		if found, err := os.ReadDir(dir); err == nil && len(found) == 1 {
			return filepath.Join(dir, found[0].Name()), nil
		}
	}
	return "", core.ErrNotFound
}

// adopt moves the files of a message being sent to its session, and describes
// them to the agent.
func (s *Sessions) adopt(session string, files []core.Attached) ([]drivers.File, error) {
	var sent []drivers.File
	for _, f := range files {
		path, err := s.attachmentPath(session, f.ID)
		if err != nil {
			return nil, err
		}
		to := filepath.Join(s.ImageDir, session, f.ID)
		if dir := filepath.Dir(path); dir != to {
			if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
				return nil, err
			}
			if err := os.Rename(dir, to); err != nil {
				return nil, err
			}
		}
		file := drivers.File{Mark: f.Mark, Name: f.Name, Path: filepath.Join(to, f.Name)}
		if f.Image {
			data, err := os.ReadFile(file.Path)
			if err != nil {
				return nil, err
			}
			file.Mime = http.DetectContentType(data)
		}
		sent = append(sent, file)
	}
	return sent, nil
}

func isImage(data []byte) bool {
	_, ok := imageTypes[http.DetectContentType(data)]
	return ok
}

// cleanName keeps a file's own name, safe to use as one.
func cleanName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r == '/' || r == '\\' || unicode.IsControl(r) {
			return -1
		}
		return r
	}, strings.ToValidUTF8(name, ""))
	// Keeping the end keeps the extension.
	if len(name) > 100 {
		name = strings.ToValidUTF8(name[len(name)-100:], "")
	}
	if name == "" || name == "." || name == ".." {
		return "arquivo"
	}
	return name
}

// readAttachment returns an attached picture; anything else is not served.
func readAttachment(dir, name string) ([]byte, bool) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, false
	}
	defer func() { _ = root.Close() }()
	folder, err := root.Open(name)
	if err != nil {
		return nil, false
	}
	found, err := folder.Readdirnames(2)
	_ = folder.Close()
	if err != nil || len(found) != 1 {
		return nil, false
	}
	data, err := root.ReadFile(name + "/" + found[0])
	return data, err == nil && isImage(data)
}
