package app

import (
	"errors"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/core"
	"luna/internal/services"
)

// Projects is bound to the frontend. No method takes a path: folders only come
// from the native dialog.
type Projects struct {
	service *services.Projects

	mu      sync.Mutex
	pending string // picked folder waiting for `git init`
}

// NewProjects binds the project use cases.
func NewProjects(service *services.Projects) *Projects { return &Projects{service: service} }

// Picked is the result of Add. All fields are empty if the user cancelled.
type Picked struct {
	ProjectID string `json:"projectId"`
	NeedsInit string `json:"needsInit"` // folder without git
}

// List returns the projects.
func (p *Projects) List() ([]core.Project, error) { return p.service.List() }

// Add opens the folder dialog and registers the chosen repository.
func (p *Projects) Add() (Picked, error) {
	dir, err := application.Get().Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("Adicionar projeto").
		PromptForSingleSelection()
	if err != nil || dir == "" {
		return Picked{}, err
	}
	project, err := p.service.Add(dir)
	if errors.Is(err, core.ErrNotARepo) {
		p.setPending(dir)
		return Picked{NeedsInit: dir}, nil
	}
	return Picked{ProjectID: project.ID}, err
}

// Init runs `git init` in the folder Add reported, after the user confirmed.
func (p *Projects) Init() (Picked, error) {
	dir := p.setPending("")
	if dir == "" {
		return Picked{}, core.ErrNotFound
	}
	project, err := p.service.Init(dir)
	return Picked{ProjectID: project.ID}, err
}

func (p *Projects) setPending(dir string) (previous string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	previous, p.pending = p.pending, dir
	return previous
}

// Trust records that the user trusts the project.
func (p *Projects) Trust(id string) error { return p.service.Trust(id) }

// Remove forgets the project.
func (p *Projects) Remove(id string) error { return p.service.Remove(id) }
