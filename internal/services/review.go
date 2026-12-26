package services

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"luna/internal/core"
	"luna/internal/git"
	"luna/internal/proctree"
)

// maxDiff bounds what is sent to the UI for one file.
const maxDiff = 512 * 1024

// File is a changed file of a session, compared with its base commit.
type File struct {
	Path      string `json:"path"`
	Status    string `json:"status"` // M, A or D
	Accepted  bool   `json:"accepted"`
	Committed bool   `json:"committed"` // accepted and already in a commit
	Added     int    `json:"added"`     // lines; zero for a binary file
	Removed   int    `json:"removed"`
}

// Diff is one file's change. Fingerprint identifies the content it shows.
type Diff struct {
	Text        string `json:"text"`
	Truncated   bool   `json:"truncated"`
	Fingerprint string `json:"fingerprint"`
}

// hasGitHead reports whether dir is a git repository with at least one commit.
func hasGitHead(dir string) bool {
	if _, err := os.Stat(filepath.Join(dir, ".git")); err != nil {
		return false
	}
	return git.HasHead(dir)
}

// reviewTree uses the real git repo when a folder session has commits, so
// external commits/pushes/merges update the diff panel immediately.
func (s *Sessions) reviewTree(v core.Session) (git.Tree, bool) {
	if v.Branch == "" && hasGitHead(v.Worktree) {
		return git.Tree{Dir: v.Worktree}, true
	}
	return s.tree(v), false
}

// reviewable returns a session whose changes can be seen and undone, along with
// its resolved review tree to avoid redundant git subprocesses.
func (s *Sessions) reviewable(id string) (core.Session, git.Tree, bool, error) {
	v, p, err := s.load(id)
	if err == nil {
		err = s.workdir(v, p)
	}
	if err != nil {
		return v, git.Tree{}, false, err
	}
	t, realGit := s.reviewTree(v)
	if v.Branch == "" && !realGit {
		if _, statErr := os.Stat(t.Shadow); statErr != nil {
			return v, t, false, core.ErrNoUndo
		}
	}
	return v, t, realGit, nil
}

// publishable is reviewable for what only an isolated copy has: a branch.
func (s *Sessions) publishable(id string) (core.Session, error) {
	v, _, _, err := s.reviewable(id)
	if (err == nil || err == core.ErrNoUndo) && v.Branch == "" {
		err = core.ErrNotIsolated
	}
	return v, err
}

// diffBase returns the commit to diff against. Real git folder sessions diff
// against HEAD so pushed/merged changes disappear right away.
func (s *Sessions) diffBase(v core.Session, realGit bool) string {
	if realGit {
		return "HEAD"
	}
	if pushed, err := s.store.Setting(pushedSetting + v.ID); err == nil && pushed != "" {
		return pushed
	}
	return v.BaseCommit
}

// Files lists the changed files. A file is accepted only while it has the
// content the user accepted, whatever the agent did to the git index.
func (s *Sessions) Files(id string) ([]File, error) {
	v, t, realGit, err := s.reviewable(id)
	if err != nil {
		return nil, err
	}
	changes, err := git.Changes(t, s.diffBase(v, realGit))
	if err != nil {
		return nil, err
	}
	lines, err := git.Lines(t, s.diffBase(v, realGit), changes)
	if err != nil {
		return nil, err
	}
	files := make([]File, len(changes))
	// In the project's folder, accepting takes the file off the list.
	if v.Branch == "" {
		for i, c := range changes {
			files[i] = File{Path: c.Path, Status: c.Status, Added: lines[c.Path].Added, Removed: lines[c.Path].Removed}
		}
		return files, nil
	}
	accepted, err := s.accepted(v)
	if err != nil {
		return nil, err
	}
	dirty, err := git.Dirty(v.Worktree)
	if err != nil {
		return nil, err
	}
	for i, c := range changes {
		ok := accepted[c.Path]
		files[i] = File{
			Path: c.Path, Status: c.Status, Accepted: ok, Committed: ok && !dirty[c.Path],
			Added: lines[c.Path].Added, Removed: lines[c.Path].Removed,
		}
	}
	return files, nil
}

// accepted lists the paths whose current content the user decided on.
func (s *Sessions) accepted(v core.Session) (map[string]bool, error) {
	prints, err := s.store.Accepted(v.ID)
	if err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(v.Worktree)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	current := map[string]bool{}
	for file, want := range prints {
		got, err := fingerprint(root, file)
		current[file] = err == nil && got == want
	}
	return current, nil
}

// changed opens the worktree if file is one of its changes: the UI cannot name
// any other path.
func (s *Sessions) changed(id, file string) (core.Session, git.Tree, bool, *os.Root, error) {
	v, t, realGit, err := s.reviewable(id)
	if err != nil {
		return v, t, realGit, nil, err
	}
	changes, err := git.Changes(t, s.diffBase(v, realGit))
	if err != nil {
		return v, t, realGit, nil, err
	}
	if !slices.ContainsFunc(changes, func(c git.Change) bool { return c.Path == file }) {
		return v, t, realGit, nil, core.ErrFileChanged
	}
	root, err := os.OpenRoot(v.Worktree)
	return v, t, realGit, root, err
}

// FileDiff returns the diff of one changed file.
func (s *Sessions) FileDiff(id, file string) (Diff, error) {
	v, t, realGit, root, err := s.changed(id, file)
	if err != nil {
		return Diff{}, err
	}
	defer func() { _ = root.Close() }()
	print, err := fingerprint(root, file)
	if err != nil {
		return Diff{}, err
	}
	text, truncated, err := git.Diff(t, s.diffBase(v, realGit), file, maxDiff)
	return Diff{text, truncated, print}, err
}

// seen is changed, plus the check that the content is still what the user saw.
func (s *Sessions) seen(id, file, print string) (core.Session, git.Tree, bool, *os.Root, error) {
	v, t, realGit, root, err := s.changed(id, file)
	if err != nil {
		return v, t, realGit, nil, err
	}
	now, err := fingerprint(root, file)
	if err == nil && now != print {
		err = core.ErrFileChanged
	}
	if err != nil {
		_ = root.Close()
		return v, t, realGit, nil, err
	}
	return v, t, realGit, root, nil
}

// Accept stages the file: for the commit, or, in the project's folder, as the
// new state to undo to.
func (s *Sessions) Accept(id, file, print string) error {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	v, t, _, root, err := s.seen(id, file, print)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	if err := git.Stage(t, file); err != nil {
		return err
	}
	if v.Branch == "" {
		return nil
	}
	return s.store.SetAccepted(id, file, print)
}

// Reject undoes the change to the file, after saving a copy of it.
func (s *Sessions) Reject(id, file, print string) error {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	v, t, realGit, root, err := s.seen(id, file, print)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	// Restoring over a folder, or under a file, would destroy without a copy.
	info, blocked, err := lstat(root, file)
	if err != nil {
		return err
	}
	base := s.diffBase(v, realGit)
	inBase := git.InBase(t, base, file)
	if (info != nil && info.IsDir()) || (blocked && inBase) {
		return core.ErrUnsupported
	}
	if info != nil {
		if err := s.backup(root, id, file, info); err != nil {
			return err
		}
	}
	if inBase {
		err = git.Restore(t, base, file)
	} else if err = git.Forget(t, file); err == nil && info != nil {
		err = root.Remove(file)
	}
	if err != nil || v.Branch == "" {
		return err
	}
	// The restored content is the user's decision too: if the change had been
	// committed, this lets the undo be committed.
	restored, err := fingerprint(root, file)
	if err != nil {
		return err
	}
	return s.store.SetAccepted(id, file, restored)
}

// backup saves a rejected file under backups/<session>/<time>/. A symlink is
// saved as a text file holding its target.
func (s *Sessions) backup(root *os.Root, id, file string, info fs.FileInfo) error {
	if !filepath.IsLocal(file) {
		return core.ErrOutsidePath
	}
	dst := filepath.Join(s.backups, id, strconv.FormatInt(time.Now().UnixNano(), 10), filepath.FromSlash(file))
	link := info.Mode()&fs.ModeSymlink != 0
	if link {
		dst += ".symlink"
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return err
	}
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	return errors.Join(copyContent(out, root, file, link), out.Close())
}

func copyContent(w io.Writer, root *os.Root, file string, link bool) error {
	if link {
		target, err := root.Readlink(file)
		if err == nil {
			_, err = io.WriteString(w, target)
		}
		return err
	}
	in, err := root.Open(file)
	if err != nil {
		return err
	}
	_, err = io.Copy(w, in)
	return errors.Join(err, in.Close())
}

// lstat describes file without following symlinks. info is nil if it does not
// exist; blocked if something that is not a folder is in the way.
func lstat(root *os.Root, file string) (info fs.FileInfo, blocked bool, err error) {
	parts := strings.Split(path.Clean(file), "/")
	for i := range parts {
		info, err = root.Lstat(path.Join(parts[:i+1]...))
		switch {
		case errors.Is(err, fs.ErrNotExist), errors.Is(err, syscall.ENOTDIR):
			return nil, false, nil
		case err != nil:
			return nil, false, err
		case i < len(parts)-1 && !info.IsDir():
			return nil, true, nil
		}
	}
	return info, false, nil
}

// fingerprint identifies the current state of a file in the worktree.
func fingerprint(root *os.Root, file string) (string, error) {
	info, _, err := lstat(root, file)
	switch {
	case err != nil:
		return "", err
	case info == nil:
		return "deleted", nil
	case info.IsDir(): // a nested repository
		return "folder", nil
	}
	hash := sha256.New()
	link := info.Mode()&fs.ModeSymlink != 0
	if err := copyContent(hash, root, file, link); err != nil {
		return "", err
	}
	kind := "file:"
	if link {
		kind = "link:"
	} else if info.Mode()&0o111 != 0 {
		kind = "exec:"
	}
	return kind + hex.EncodeToString(hash.Sum(nil)), nil
}

// Edit opens a changed file in the external editor.
func (s *Sessions) Edit(id, file, editor string) error {
	v, _, _, root, err := s.changed(id, file)
	if err != nil {
		return err
	}
	_ = root.Close()
	return openIn(v, file, editor)
}

// EditFile opens any file of the session's folder in the external editor.
func (s *Sessions) EditFile(id, file, editor string) error {
	v, root, err := s.folder(id)
	if err != nil {
		return err
	}
	_ = root.Close()
	if !filepath.IsLocal(file) {
		return core.ErrOutsidePath
	}
	return openIn(v, file, editor)
}

func openIn(v core.Session, file, editor string) error {
	// The editor follows symlinks, so the real target must be in the worktree.
	top, err := filepath.EvalSymlinks(v.Worktree)
	if err != nil {
		return err
	}
	target, err := filepath.EvalSymlinks(filepath.Join(v.Worktree, filepath.FromSlash(file)))
	if err != nil {
		return core.ErrUnsupported
	}
	if rel, err := filepath.Rel(top, target); err != nil || !filepath.IsLocal(rel) {
		return core.ErrOutsidePath
	}
	if err := proctree.SafeArgs(editor, []string{target}); err != nil {
		return core.ErrUnsupported
	}
	cmd := exec.Command(editor, target)
	cmd.Dir = v.Worktree
	if err := cmd.Start(); err != nil {
		return core.ErrNoEditor
	}
	go func() { _ = cmd.Wait() }() // reap it
	return nil
}
