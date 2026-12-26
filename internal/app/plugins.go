package app

import (
	"net/http"
	"os/exec"
	"path"
	"strings"

	"luna/internal/services"
)

// Plugins is bound to the frontend.
type Plugins struct{ plugins *services.Plugins }

// NewPlugins binds the plugin folder.
func NewPlugins(plugins *services.Plugins) *Plugins { return &Plugins{plugins} }

// List returns the plugins found.
func (s *Plugins) List() ([]services.Plugin, error) { return s.plugins.List() }

// OfficialList returns Luna's 4 official plugins with their enabled state.
func (s *Plugins) OfficialList() ([]services.OfficialPlugin, error) {
	return s.plugins.OfficialPlugins()
}

// SetOfficialEnabled turns one of Luna's official plugins on or off.
func (s *Plugins) SetOfficialEnabled(id string, on bool) error {
	return s.plugins.SetOfficialEnabled(id, on)
}

// Safe says Luna was started with --no-plugins.
func (s *Plugins) Safe() bool { return s.plugins.Safe() }

// SetEnabled turns a plugin on or off.
func (s *Plugins) SetEnabled(id string, on bool) error { return s.plugins.SetEnabled(id, on) }

// WorktreeBranchPerRequest reports whether the worktree plugin instructs agents
// to create a branch per user request (enabled by default).
func (s *Plugins) WorktreeBranchPerRequest() bool { return s.plugins.WorktreeBranchPerRequest() }

// SetWorktreeBranchPerRequest toggles branch creation per user request in worktrees.
func (s *Plugins) SetWorktreeBranchPerRequest(on bool) error {
	return s.plugins.SetWorktreeBranchPerRequest(on)
}

// Load returns the files of an enabled plugin to be compiled.
func (s *Plugins) Load(id string) (services.PluginCode, error) { return s.plugins.Load(id) }

// Publish serves the compiled files, in the order Load gave them.
func (s *Plugins) Publish(id string, compiled []string) error {
	return s.plugins.Publish(id, compiled)
}

// Theme returns the chosen theme.
func (s *Plugins) Theme() (string, error) { return s.plugins.Theme() }

// SetTheme records the chosen theme.
func (s *Plugins) SetTheme(theme string) error { return s.plugins.SetTheme(theme) }

// Call asks a plugin's Go program.
func (s *Plugins) Call(id, method, params string) (string, error) {
	return s.plugins.Call(id, method, params)
}

// DriverList returns the external conversation drivers provided by loaded plugins.
func (s *Plugins) DriverList() []services.PluginDriverInfo {
	return s.plugins.DriverInfos()
}

// GetData returns a plugin-scoped value from Luna's store.
func (s *Plugins) GetData(id, key string) (string, error) {
	return s.plugins.GetData(id, key)
}

// SetData saves a plugin-scoped value in Luna's store.
func (s *Plugins) SetData(id, key, value string) error {
	return s.plugins.SetData(id, key, value)
}

// Install downloads a plugin from a git address.
func (s *Plugins) Install(address string) error { return s.plugins.Install(address) }

// CheckUpdate tells what a downloaded plugin has new.
func (s *Plugins) CheckUpdate(id string) (services.PluginUpdate, error) {
	return s.plugins.CheckUpdate(id)
}

// Update applies the update the user confirmed.
func (s *Plugins) Update(id, target string) error { return s.plugins.Update(id, target) }

// OpenFolder shows the plugins folder in the file manager.
func (s *Plugins) OpenFolder() error {
	dir, err := s.plugins.Dir()
	if err != nil {
		return err
	}
	cmd := exec.Command(fileManager, dir)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// ServePlugins answers the addresses under /plugins/ with the plugins' code.
// served is looked up on each request, as it is set up after the application.
func ServePlugins(served func(address string) ([]byte, bool)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasPrefix(r.URL.Path, "/plugins/") {
				next.ServeHTTP(w, r)
				return
			}
			data, ok := served(r.URL.Path)
			if !ok {
				http.NotFound(w, r)
				return
			}
			kind := "text/javascript; charset=utf-8" // compiled TypeScript too
			switch path.Ext(r.URL.Path) {
			case ".css":
				kind = "text/css; charset=utf-8"
			case ".png", ".jpg", ".webp":
				kind = http.DetectContentType(data)
			}
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Content-Type", kind)
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write(data)
		})
	}
}
