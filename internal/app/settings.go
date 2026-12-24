package app

import (
	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/services"
)

// Settings is bound to the frontend. It never returns a secret.
type Settings struct {
	paths    *services.Paths
	sessions *services.Sessions
}

// NewSettings binds the preferences.
func NewSettings(paths *services.Paths, sessions *services.Sessions) *Settings {
	return &Settings{paths, sessions}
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
	HasKey  bool    `json:"hasKey"`

	Codex        Program `json:"codex"`
	CodexAdapter Program `json:"codexAdapter"`
	OpenCode     Program `json:"openCode"`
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

// Get returns the preferences. A keyring failure is reported.
func (s *Settings) Get() (Preferences, error) {
	hasKey, err := s.sessions.HasKey()
	return Preferences{
		Claude:  s.program(services.ProgramClaude),
		Adapter: s.program(services.ProgramAdapter),
		Editor:  s.program(services.ProgramEditor),
		HasKey:  hasKey,

		Codex:        s.program(services.ProgramCodex),
		CodexAdapter: s.program(services.ProgramCodexAdapter),
		OpenCode:     s.program(services.ProgramOpenCode),
	}, err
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

// SetKey stores the API key; an empty one removes it.
func (s *Settings) SetKey(key string) error { return s.sessions.SetKey(key) }
