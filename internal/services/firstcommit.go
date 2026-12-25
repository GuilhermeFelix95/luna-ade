package services

import (
	"path/filepath"
	"strings"

	"luna/internal/git"
)

// shownFiles is how many names the confirmation lists.
const shownFiles = 6

// FirstCommit is what the user is asked to confirm before Luna makes the only
// commit it makes on its own account (specs/regras-de-negocio.md).
type FirstCommit struct {
	Files   []string `json:"files"` // the first ones
	Total   int      `json:"total"`
	Secrets []string `json:"secrets"` // names that look like they hold keys
}

// secret says the file's name is one that usually holds passwords or keys.
func secret(path string) bool {
	name := strings.ToLower(filepath.Base(path))
	return strings.HasPrefix(name, ".env") || strings.HasPrefix(name, "id_rsa") ||
		strings.HasSuffix(name, ".pem") || strings.HasSuffix(name, ".key")
}

// needsCommit says the folder is a repository that has no commit yet.
func needsCommit(dir string) bool {
	root, err := git.Root(dir)
	if err != nil || root != dir {
		return false
	}
	_, err = git.Head(dir)
	return err != nil
}

// FirstCommitPreview tells what the first commit of the project would take in.
func (s *Sessions) FirstCommitPreview(projectID string) (FirstCommit, error) {
	preview := FirstCommit{Files: []string{}, Secrets: []string{}}
	p, err := s.store.Project(projectID)
	if err != nil || !needsCommit(p.Path) {
		return preview, err
	}
	files, err := git.FirstFiles(p.Path)
	if err != nil {
		return preview, err
	}
	preview.Total = len(files)
	preview.Files = append(preview.Files, files[:min(shownFiles, len(files))]...)
	for _, f := range files {
		if secret(f) && len(preview.Secrets) < shownFiles {
			preview.Secrets = append(preview.Secrets, f)
		}
	}
	return preview, nil
}

// CreateFirstCommit makes it. A project that already has a commit is left alone.
func (s *Sessions) CreateFirstCommit(projectID string) error {
	op := s.sessionOpLock("project:" + projectID)
	op.Lock()
	defer op.Unlock()
	p, err := s.store.Project(projectID)
	if err != nil || !needsCommit(p.Path) {
		return err
	}
	return git.FirstCommit(p.Path)
}
