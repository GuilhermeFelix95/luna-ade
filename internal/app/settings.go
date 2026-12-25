package app

import (
	"github.com/wailsapp/wails/v3/pkg/application"
	"sync"

	"luna/internal/agent"
	"luna/internal/drivers"
	"luna/internal/drivers/terminal"
	"luna/internal/services"
)

// Settings is bound to the frontend. It never returns a secret.
type Settings struct {
	paths     *services.Paths
	login     *services.Login
	providers *agent.Providers
}

// NewSettings binds the preferences.
func NewSettings(paths *services.Paths, providers *agent.Providers) *Settings {
	return &Settings{paths: paths, providers: providers, login: services.NewLogin(paths, Events{}, func(path string, args []string) drivers.Driver { return terminal.Driver{Path: path, Args: args} })}
}

// Connections says which CLIs are logged in. It runs them, so it takes a while.
func (s *Settings) Connections() services.Connections { return s.paths.Connections() }

// StartLogin runs the login command of "codex", "opencode" or "agy".
func (s *Settings) StartLogin(program string, cols, rows uint16) error {
	return s.login.Start(program, cols, rows)
}

// InstallCommands returns the allowlisted user-space install commands and links.
func (s *Settings) InstallCommands() []services.InstallInfo { return services.InstallCommands() }

// StartInstall runs the allowlisted installer for program in the login terminal.
func (s *Settings) StartInstall(program string, cols, rows uint16) error {
	return s.login.StartInstall(program, cols, rows)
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
	LunaReady bool    `json:"lunaReady"`
	Claude    Program `json:"claude"`
	Adapter   Program `json:"adapter"`
	Editor    Program `json:"editor"`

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
	ready := false
	if s.providers != nil {
		if profiles, err := s.providers.List(); err == nil {
			for _, p := range profiles {
				if p.Credential == "stored" || p.Credential == "temporary" || (p.Kind == "compatible" && p.Credential == "none") {
					ready = true
					break
				}
			}
		}
	}
	var prefs Preferences
	prefs.LunaReady = ready
	prefs.Editor = s.program(services.ProgramEditor)
	var wg sync.WaitGroup
	tasks := []struct {
		name string
		dst  *Program
	}{
		{services.ProgramClaude, &prefs.Claude},
		{services.ProgramAdapter, &prefs.Adapter},
		{services.ProgramCodex, &prefs.Codex},
		{services.ProgramCodexAdapter, &prefs.CodexAdapter},
		{services.ProgramOpenCode, &prefs.OpenCode},
		{services.ProgramAntigravity, &prefs.Antigravity},
	}
	for _, t := range tasks {
		wg.Add(1)
		go func(name string, dst *Program) {
			defer wg.Done()
			*dst = s.program(name)
		}(t.name, t.dst)
	}
	wg.Wait()
	return prefs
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
