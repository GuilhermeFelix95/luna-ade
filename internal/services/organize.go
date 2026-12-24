package services

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"luna/internal/core"
	"luna/internal/git"
)

// Creating, moving and deleting from the "Arquivos" tab. Nothing is ever
// overwritten or erased, and .git is left alone.

const maxFolders = 500

// trashCommand moves a file to the system trash, which can give it back.
var trashCommand = []string{"gio", "trash", "--"}

// place checks a path that is about to change and returns it with the symlinks
// of its folders followed. The last name is kept: a link is handled as a link.
func place(worktree, file string) (string, error) {
	file = filepath.Clean(file)
	if !filepath.IsLocal(file) || file == "." {
		return "", core.ErrOutsidePath
	}
	top, err := filepath.EvalSymlinks(worktree)
	if err != nil {
		return "", err
	}
	folder, err := filepath.EvalSymlinks(filepath.Join(top, filepath.Dir(file)))
	if err != nil {
		return "", core.ErrNotFound
	}
	real, err := filepath.Rel(top, filepath.Join(folder, filepath.Base(file)))
	if err != nil || !filepath.IsLocal(real) {
		return "", core.ErrOutsidePath
	}
	if slices.Contains(strings.Split(real, string(filepath.Separator)), ".git") {
		return "", core.ErrProtected
	}
	return real, nil
}

// free refuses a name that is taken.
func free(root *os.Root, file string) error {
	if _, err := root.Lstat(file); !errors.Is(err, fs.ErrNotExist) {
		return core.ErrExists
	}
	return nil
}

// NewEntry makes an empty file or folder.
func (s *Sessions) NewEntry(id, file string, dir bool) error {
	v, root, err := s.folder(id)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	if file, err = place(v.Worktree, file); err != nil {
		return err
	}
	if err := free(root, file); err != nil {
		return err
	}
	if dir {
		return saveError(root.Mkdir(file, 0o755))
	}
	f, err := root.OpenFile(file, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return saveError(err)
	}
	return f.Close()
}

// Move renames a file or folder, or takes it to another folder.
func (s *Sessions) Move(id, from, to string) error {
	v, root, err := s.folder(id)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	if from, err = place(v.Worktree, from); err != nil {
		return err
	}
	if to, err = place(v.Worktree, to); err != nil {
		return err
	}
	if to == from {
		return nil
	}
	if strings.HasPrefix(to, from+string(filepath.Separator)) {
		return core.ErrBadName // a folder into itself
	}
	if err := free(root, to); err != nil {
		return err
	}
	return saveError(root.Rename(from, to))
}

// Trash sends a file or folder to the system trash. If that cannot be done,
// nothing is deleted.
func (s *Sessions) Trash(id, file string) error {
	v, root, err := s.folder(id)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	if file, err = place(v.Worktree, file); err != nil {
		return err
	}
	if _, err := root.Lstat(file); err != nil {
		return core.ErrNotFound
	}
	top, err := filepath.EvalSymlinks(v.Worktree)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	args := append(slices.Clone(trashCommand[1:]), filepath.Join(top, file))
	if err := exec.CommandContext(ctx, trashCommand[0], args...).Run(); err != nil {
		return core.ErrNoTrash
	}
	return nil
}

// Folders lists where something can be moved to: every folder that git does not
// ignore, one level at a time, so each level asks git only once.
func (s *Sessions) Folders(id string) ([]string, error) {
	v, root, err := s.folder(id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = root.Close() }()
	all := []string{}
	for level := []string{"."}; len(level) > 0 && len(all) < maxFolders; {
		var next []string
		for _, dir := range level {
			found, err := fs.ReadDir(root.FS(), dir)
			if err != nil {
				continue // unreadable: not offered
			}
			for _, f := range found {
				if f.IsDir() && f.Name() != ".git" {
					next = append(next, path.Join(dir, f.Name()))
				}
			}
		}
		next = next[:min(len(next), maxFolders-len(all))]
		ignored, err := git.Ignored(v.Worktree, next)
		if err != nil {
			return nil, err
		}
		level = slices.DeleteFunc(next, func(d string) bool { return ignored[d] })
		all = append(all, level...)
	}
	slices.Sort(all)
	return all, nil
}
