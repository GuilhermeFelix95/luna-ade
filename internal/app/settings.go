package app

import (
	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
	"luna/internal/services"
)

// Settings is bound to the frontend. It never returns a secret.
type Settings struct {
	paths *services.Paths
	login *services.Login
}

// NewSettings binds the preferences.
func NewSettings(paths *services.Paths) *Settings {
	return &Settings{paths, services.NewLogin(paths, Events{},
		func(path string, args []string) drivers.Driver { return terminal.Driver{Path: path, Args: args} })}
}

// Connections says which CLIs are logged in. It runs them, so it takes a while.
func (s *Settings) Connections() services.Connections { return s.paths.Connections() }

// StartLogin runs the login command of "codex", "opencode" or "agy".
func (s *Settings) StartLogin(program string, cols, rows uint16) error {
	return s.login.Start(program, cols, rows)
}

// WriteLogin sends what the user typed in the login terminal.
func (s *Settings) WriteLogin(data string) error { return s.login.Write(data) }

// StopLogin ends the login command.
func (s *Settings) StopLogin() { s.login.Stop() }

// ServiceShutdown ends a login left open when the app quits.
func (s *Settings) ServiceShutdown() error {
	s.login.Stop()
	return nil
}

// Program is where a program was found; empty if it was not.
type Program struct {
	Path    string `json:"path"`
	Version string `json:"version"`
}

// Preferences is what the settings dialog shows.
type Preferences struct {
	Claude  Program `json:"claude"`
	Adapter Program `json:"adapter"`
	Editor  Program `json:"editor"`

	Codex        Program `json:"codex"`
	CodexAdapter Program `json:"codexAdapter"`
	OpenCode     Program `json:"openCode"`
	Antigravity  Program `json:"antigravity"`
}

func (s *Settings) program(name string) Program {
	path, err := s.paths.Find(name)
	if err != nil {
		return Program{}
	}
	// The editor is not run just to be asked its version: it may open a window.
	if name == services.ProgramEditor {
		return Program{Path: path}
	}
	return Program{Path: path, Version: s.paths.Version(path)}
}

// Get returns the preferences.
func (s *Settings) Get() Preferences {
	return Preferences{
		Claude:  s.program(services.ProgramClaude),
		Adapter: s.program(services.ProgramAdapter),
		Editor:  s.program(services.ProgramEditor),

		Codex:        s.program(services.ProgramCodex),
		CodexAdapter: s.program(services.ProgramCodexAdapter),
		OpenCode:     s.program(services.ProgramOpenCode),
		Antigravity:  s.program(services.ProgramAntigravity),
	}
}

// PickPath lets the user choose a program in the native dialog, so that the
// frontend cannot name what Luna runs.
func (s *Settings) PickPath(program string) error {
	path, err := application.Get().Dialog.OpenFile().SetTitle(program).PromptForSingleSelection()
	if err != nil || path == "" {
		return err
	}
	return s.paths.Choose(program, path)
}
