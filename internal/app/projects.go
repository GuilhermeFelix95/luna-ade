package app

import (
	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/core"
	"luna/internal/services"
)

// Projects is bound to the frontend. No method takes a path: folders only come
// from the native dialog.
type Projects struct{ service *services.Projects }

// NewProjects binds the project use cases.
func NewProjects(service *services.Projects) *Projects { return &Projects{service} }

// List returns the projects.
func (p *Projects) List() ([]core.Project, error) { return p.service.List() }

// Add opens the folder dialog and registers the chosen folder. It returns the
// project's id, empty if the user cancelled.
func (p *Projects) Add() (string, error) {
	dir, err := application.Get().Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("Abrir pasta").
		PromptForSingleSelection()
	if err != nil || dir == "" {
		return "", err
	}
	project, err := p.service.Add(dir)
	return project.ID, err
}

// Remove forgets the project.
func (p *Projects) Remove(id string) error { return p.service.Remove(id) }
