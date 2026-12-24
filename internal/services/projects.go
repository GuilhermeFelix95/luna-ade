package services

import (
	"os"
	"path/filepath"

	"luna/internal/core"
	"luna/internal/store/sqlite"
)

// Projects manages the folders known to Luna.
type Projects struct{ store *sqlite.Store }

// NewProjects returns the project use cases.
func NewProjects(store *sqlite.Store) *Projects { return &Projects{store} }

// List returns the projects with their icons, flagging those whose folder is
// gone.
func (p *Projects) List() ([]core.Project, error) {
	projects, err := p.store.Projects()
	for i := range projects {
		if info, statErr := os.Stat(projects[i].Path); statErr != nil || !info.IsDir() {
			projects[i].Missing = true
		} else {
			projects[i].Icon = projectIcon(projects[i].Path)
		}
	}
	return projects, err
}

// Add registers the folder dir.
func (p *Projects) Add(dir string) (core.Project, error) {
	dir, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return core.Project{}, core.ErrNotADir
	}
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		return core.Project{}, core.ErrNotADir
	}
	return p.store.AddProject(core.Project{
		ID: newID(), Name: filepath.Base(dir), Path: dir, CreatedAt: now(),
	})
}

// Remove forgets the project; the folder is left alone.
func (p *Projects) Remove(id string) error { return p.store.RemoveProject(id) }
