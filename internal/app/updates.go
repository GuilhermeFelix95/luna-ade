package app

import "luna/internal/services"

// Updates is bound to the frontend. It takes a program's id, never a path.
type Updates struct{ service *services.Updates }

// NewUpdates binds the update use cases.
func NewUpdates(service *services.Updates) *Updates { return &Updates{service} }

// Check returns the programs with a newer version published.
func (u *Updates) Check() []services.Update { return u.service.Check() }

// Run installs the newest version of a supported CLI or ACP adapter and returns it.
func (u *Updates) Run(program string) (string, error) { return u.service.Run(program) }

// AutoUpdate reports whether Luna automatically updates CLIs in the background.
func (u *Updates) AutoUpdate() (bool, error) { return u.service.AutoUpdate() }

// SetAutoUpdate enables or disables automatic background CLI updates.
func (u *Updates) SetAutoUpdate(on bool) error { return u.service.SetAutoUpdate(on) }
