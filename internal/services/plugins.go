package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"

	"luna/internal/core"
	"luna/internal/store/sqlite"
)

// Limits of one plugin (specs/plugins.md).
const (
	maxManifest    = 64 << 10
	maxPluginFile  = 1 << 20
	maxPluginFiles = 200
	maxPluginBytes = 8 << 20
	maxWallpaper   = 5 << 20
)

const themeSetting = "theme"

var pluginID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

// Theme is a stylesheet a plugin offers.
type Theme struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	File string `json:"file"`
	// Wallpaper is an image drawn behind the conversation, or "".
	Wallpaper string `json:"wallpaper"`
}

// Plugin is a folder of the plugins directory, as its plugin.json says.
type Plugin struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Version     string  `json:"version"`
	Description string  `json:"description"`
	Main        string  `json:"main"`
	Go          string  `json:"go"`     // folder of its Go program, or ""
	Source      string  `json:"source"` // address it was downloaded from, or ""
	Themes      []Theme `json:"themes"`
	Enabled     bool    `json:"enabled"`
	Error       string  `json:"error"`
}

// PluginFile is a TypeScript file waiting to be compiled.
type PluginFile struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// PluginCode is what an enabled plugin brings: the address its files are served
// at and the ones the window has to compile first.
type PluginCode struct {
	Base  string       `json:"base"`
	Files []PluginFile `json:"files"`
}

type loaded struct {
	base    string
	sources []string // paths of the files to compile, in the order handed out
}

// Plugins finds the user's plugins and serves their code. The UI never names a
// path: it names a plugin, and hands back compiled files in the order it got them.
type Plugins struct {
	store *sqlite.Store
	dir   string
	safe  bool // started with --no-plugins: nothing is loaded

	mu     sync.Mutex
	round  int
	loaded map[string]loaded
	served map[string][]byte // by address

	programs map[string]*program // Go programs running, by plugin
}

// NewPlugins reads plugins from dir.
func NewPlugins(store *sqlite.Store, dir string, safe bool) *Plugins {
	return &Plugins{store: store, dir: dir, safe: safe, loaded: map[string]loaded{}, served: map[string][]byte{}, programs: map[string]*program{}}
}

// Safe says Luna was started without plugins.
func (p *Plugins) Safe() bool { return p.safe }

// Dir returns the plugins directory, creating it.
func (p *Plugins) Dir() (string, error) { return p.dir, os.MkdirAll(p.dir, 0o700) }

// List returns every plugin folder, in name order.
func (p *Plugins) List() ([]Plugin, error) {
	dir, err := p.Dir()
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	list := []Plugin{}
	for _, e := range entries {
		if !e.IsDir() || !pluginID.MatchString(e.Name()) {
			continue
		}
		plugin, err := p.read(e.Name())
		if err != nil {
			plugin = Plugin{ID: e.Name(), Name: e.Name(), Error: err.Error()}
		}
		on, err := p.store.Setting("plugin:" + e.Name())
		if err != nil {
			return nil, err
		}
		plugin.Enabled = on == "on"
		if _, address, err := p.source(e.Name()); err == nil {
			plugin.Source = address
		} else {
			plugin.Source = ""
		}
		list = append(list, plugin)
	}
	return list, nil
}

func (p *Plugins) read(id string) (Plugin, error) {
	root, err := os.OpenRoot(filepath.Join(p.dir, id))
	if err != nil {
		return Plugin{}, err
	}
	defer func() { _ = root.Close() }()
	data, err := readPluginFile(root, "plugin.json", maxManifest)
	if err != nil {
		return Plugin{}, fmt.Errorf("plugin.json: %w", err)
	}
	var v Plugin
	if err := json.Unmarshal(data, &v); err != nil {
		return Plugin{}, fmt.Errorf("plugin.json: %w", err)
	}
	v.ID, v.Error, v.Source = id, "", ""
	if v.Name == "" {
		v.Name = id
	}
	files := []string{v.Main}
	for _, t := range v.Themes {
		if path.Ext(t.File) != ".css" || !pluginID.MatchString(t.ID) {
			return Plugin{}, fmt.Errorf("tema %q: precisa de id e de um arquivo .css", t.ID)
		}
		files = append(files, t.File)
		if t.Wallpaper != "" {
			if !slices.Contains([]string{".png", ".jpg", ".webp"}, path.Ext(t.Wallpaper)) {
				return Plugin{}, fmt.Errorf("tema %q: o fundo precisa ser .png, .jpg ou .webp", t.ID)
			}
			files = append(files, t.Wallpaper)
		}
	}
	for _, f := range files {
		if f == "" {
			continue
		}
		if info, err := root.Lstat(f); err != nil || !info.Mode().IsRegular() {
			return Plugin{}, fmt.Errorf("arquivo não encontrado: %s", f)
		}
	}
	if v.Go != "" {
		if !fs.ValidPath(v.Go) {
			return Plugin{}, fmt.Errorf("pasta do programa inválida: %s", v.Go)
		}
		if info, err := root.Lstat(path.Join(v.Go, "go.mod")); err != nil || !info.Mode().IsRegular() {
			return Plugin{}, fmt.Errorf("a pasta %s precisa de um go.mod", v.Go)
		}
	}
	return v, nil
}

// readPluginFile reads a regular file inside root, never following a link out.
func readPluginFile(root *os.Root, name string, limit int64) ([]byte, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > limit {
		return nil, errors.New("não é um arquivo ou é grande demais")
	}
	return root.ReadFile(name)
}

// SetEnabled turns a plugin on or off.
func (p *Plugins) SetEnabled(id string, on bool) error {
	if !pluginID.MatchString(id) {
		return core.ErrNotFound
	}
	if info, err := os.Lstat(filepath.Join(p.dir, id)); err != nil || !info.IsDir() {
		return core.ErrNotFound
	}
	value := ""
	if on {
		value = "on"
	}
	p.forget(id)
	return p.store.SetSetting("plugin:"+id, value)
}

func (p *Plugins) forget(id string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for address := range p.served {
		if strings.HasPrefix(address, "/plugins/"+id+"/") {
			delete(p.served, address)
		}
	}
	delete(p.loaded, id)
	if running := p.programs[id]; running != nil {
		running.stop()
		delete(p.programs, id)
	}
}

// Load reads the code of an enabled plugin. Each load has its own address, as
// the window keeps a module it has already imported.
func (p *Plugins) Load(id string) (PluginCode, error) {
	on, err := p.store.Setting("plugin:" + id)
	if err != nil {
		return PluginCode{}, err
	}
	if p.safe || on != "on" || !pluginID.MatchString(id) {
		return PluginCode{}, core.ErrNotFound
	}
	root, err := os.OpenRoot(filepath.Join(p.dir, id))
	if err != nil {
		return PluginCode{}, err
	}
	defer func() { _ = root.Close() }()

	manifest, err := p.read(id)
	if err != nil {
		return PluginCode{}, err
	}
	// The only images served are the ones a theme asks for.
	wallpapers := map[string]bool{}
	for _, t := range manifest.Themes {
		if t.Wallpaper != "" {
			wallpapers[t.Wallpaper] = true
		}
	}

	p.forget(id)
	bin := ""
	if manifest.Go != "" {
		if bin, err = p.buildProgram(id, manifest.Go); err != nil {
			return PluginCode{}, err
		}
	}
	p.mu.Lock()
	p.round++
	round := p.round
	p.mu.Unlock()

	code := PluginCode{Base: fmt.Sprintf("/plugins/%s/%d/", id, round), Files: []PluginFile{}}
	entry, count, total := loaded{base: code.Base}, 0, int64(0)
	staged := map[string][]byte{}
	err = fs.WalkDir(root.FS(), ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if name != "." && (d.Name() == "node_modules" || strings.HasPrefix(d.Name(), ".")) {
				return fs.SkipDir
			}
			return nil
		}
		ext := path.Ext(name)
		limit := int64(maxPluginFile)
		if wallpapers[name] {
			limit = maxWallpaper
		} else if ext != ".ts" && ext != ".js" && ext != ".css" {
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		data, err := readPluginFile(root, name, limit)
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		count, total = count+1, total+int64(len(data))
		if count > maxPluginFiles || total > maxPluginBytes {
			return errors.New("o plugin tem arquivos demais")
		}
		if ext == ".ts" {
			code.Files = append(code.Files, PluginFile{name, string(data)})
			entry.sources = append(entry.sources, name)
		} else {
			staged[code.Base+name] = data
		}
		return nil
	})
	if err != nil {
		return PluginCode{}, err
	}
	var running *program
	if bin != "" {
		running, err = startProgram(bin, filepath.Join(p.dir, id))
		if err != nil {
			return PluginCode{}, err
		}
	}
	p.mu.Lock()
	for k, v := range staged {
		p.served[k] = v
	}
	if running != nil {
		p.programs[id] = running
	}
	p.loaded[id] = entry
	p.mu.Unlock()
	return code, nil
}

// Publish serves the compiled form of the files Load handed out.
func (p *Plugins) Publish(id string, compiled []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	entry, ok := p.loaded[id]
	if !ok || len(compiled) != len(entry.sources) {
		return core.ErrNotFound
	}
	for i, name := range entry.sources {
		p.served[entry.base+name] = []byte(compiled[i])
	}
	return nil
}

// Served returns the file at an address under /plugins/.
func (p *Plugins) Served(address string) ([]byte, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	data, ok := p.served[address]
	return data, ok
}

// Theme returns the chosen theme as "plugin/theme", or "" for Luna's own.
func (p *Plugins) Theme() (string, error) { return p.store.Setting(themeSetting) }

// SetTheme records the chosen theme.
func (p *Plugins) SetTheme(theme string) error {
	id, name, ok := strings.Cut(theme, "/")
	if theme != "" && (!ok || !pluginID.MatchString(id) || !pluginID.MatchString(name)) {
		return core.ErrNotFound
	}
	return p.store.SetSetting(themeSetting, theme)
}
