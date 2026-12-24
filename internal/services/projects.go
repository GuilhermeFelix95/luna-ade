package services

import (
	"os"
	"path/filepath"

	"luna/internal/core"
	"luna/internal/git"
	"luna/internal/store/sqlite"
)

// Projects manages the repositories known to Luna.
type Projects struct{ store *sqlite.Store }

// NewProjects returns the project use cases.
func NewProjects(store *sqlite.Store) *Projects { return &Projects{store} }

// List returns the projects, flagging those whose folder is gone.
func (p *Projects) List() ([]core.Project, error) {
	projects, err := p.store.Projects()
	for i := range projects {
		if info, statErr := os.Stat(projects[i].Path); statErr != nil || !info.IsDir() {
			projects[i].Missing = true
		}
	}
	return projects, err
}

// Add registers the repository containing dir.
func (p *Projects) Add(dir string) (core.Project, error) {
	root, err := git.Root(dir)
	if err != nil {
		return core.Project{}, err
	}
	return p.store.AddProject(core.Project{
		ID: newID(), Name: filepath.Base(root), Path: root, CreatedAt: now(),
	})
}

// Init creates a repository in dir, after the user confirmed, and adds it.
func (p *Projects) Init(dir string) (core.Project, error) {
	if err := git.Init(dir); err != nil {
		return core.Project{}, err
	}
	return p.Add(dir)
}

// Trust marks the project as trusted by the user.
func (p *Projects) Trust(id string) error { return p.store.Trust(id, now()) }

// Remove forgets the project; the repository is left alone.
func (p *Projects) Remove(id string) error { return p.store.RemoveProject(id) }
