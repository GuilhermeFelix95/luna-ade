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

const (
	themeSetting      = "theme"
	pluginDataPrefix  = "plugin-data:"
	maxPluginDataKey  = 128
	maxPluginDataSize = 256 << 10
	maxPluginDataKeys = 1000
)

var (
	pluginID      = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	pluginDataKey = regexp.MustCompile(`^[a-zA-Z0-9._:/-]{1,128}$`)
	pluginToolID  = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)
)

// Theme is a stylesheet a plugin offers.
type Theme struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	File string `json:"file"`
	// Wallpaper is an image drawn behind the conversation, or "".
	Wallpaper string `json:"wallpaper"`
}

// PluginTool describes a tool a plugin exposes to agents via its Go program.
type PluginTool struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	InputSchema json.RawMessage `json:"inputSchema,omitempty"`
}

// PluginDriver describes an external conversation driver provided by a plugin.
type PluginDriver struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Mode string `json:"mode"` // currently "acp"
}

// Plugin is a folder of the plugins directory, as its plugin.json says.
type Plugin struct {
	ID          string         `json:"id"`
	Name        string         `json:"name"`
	Version     string         `json:"version"`
	Description string         `json:"description"`
	Main        string         `json:"main"`
	Go          string         `json:"go"`     // folder of its Go program, or ""
	Source      string         `json:"source"` // address it was downloaded from, or ""
	Themes      []Theme        `json:"themes"`
	Hooks       []string       `json:"hooks,omitempty"`    // e.g. ["prompt"]
	Tools       []PluginTool   `json:"tools,omitempty"`    // exposed via tool.call
	Drivers     []PluginDriver `json:"drivers,omitempty"`  // exposed via driver.*
	GoStatus    string         `json:"goStatus,omitempty"` // "running", "stopped", or ""
	Enabled     bool           `json:"enabled"`
	Error       string         `json:"error"`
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

	mu             sync.Mutex
	round          int
	closed         bool
	gen            map[string]int // incremented on every Load/forget/Close to drop stale loads
	loaded         map[string]loaded
	served         map[string][]byte // by address
	programs       map[string]*program
	manifests      map[string]Plugin
	driverSub      map[string]*driverSub
	mcp            *pluginMCPServer
	renameWorktree func(sessionID, branchType, slug, title string) (core.Session, error)
	createThreads  func(sessionID string, tasks []ThreadTask) (string, error)
	// OnEvent, if set, receives unsolicited push events from a plugin's Go program.
	OnEvent func(pluginID, event string, data json.RawMessage)
}

// SetWorktreeRenamer wires the session worktree renamer used by the official
// worktree-por-conversa plugin's built-in MCP tool.
func (p *Plugins) SetWorktreeRenamer(fn func(sessionID, branchType, slug, title string) (core.Session, error)) {
	if p == nil {
		return
	}
	p.mu.Lock()
	p.renameWorktree = fn
	p.mu.Unlock()
}

// SetThreadCreator wires the official worktree plugin's create_threads tool.
func (p *Plugins) SetThreadCreator(fn func(sessionID string, tasks []ThreadTask) (string, error)) {
	p.mu.Lock()
	p.createThreads = fn
	p.mu.Unlock()
}

// NewPlugins reads plugins from dir.
func NewPlugins(store *sqlite.Store, dir string, safe bool) *Plugins {
	return &Plugins{
		store:     store,
		dir:       dir,
		safe:      safe,
		gen:       map[string]int{},
		loaded:    map[string]loaded{},
		served:    map[string][]byte{},
		programs:  map[string]*program{},
		manifests: map[string]Plugin{},
		driverSub: map[string]*driverSub{},
	}
}

// BuiltinWorktreePluginID is the official hook plugin that creates an isolated
// git worktree automatically whenever a new conversation is opened in a Git project.
const (
	BuiltinWorktreePluginID       = "worktree-por-conversa"
	builtinWorktreeRenameToolName = "rename_worktree"
	worktreeBranchPerRequestKey   = "plugin:" + BuiltinWorktreePluginID + ":branch_per_request"
)

const builtinThreadsToolName = "create_threads"

func builtinThreadsTool() PluginTool {
	return PluginTool{
		Name:        builtinThreadsToolName,
		Description: "Cria uma thread (branch e worktree próprios) por tarefa independente. Use só quando o usuário pedir para fazer em paralelo ou dividir em threads.",
		InputSchema: json.RawMessage(`{"type":"object","required":["tasks"],"properties":{"tasks":{"type":"array","items":{"type":"object","required":["type","slug","title","description"],"properties":{"type":{"type":"string","description":"feat, fix, refactor, docs, test ou chore"},"slug":{"type":"string","description":"kebab-case curto"},"title":{"type":"string"},"description":{"type":"string","description":"a tarefa completa, com contexto e arquivos relevantes: a thread só recebe isto"}}}}}}`),
	}
}

func builtinWorktreeRenameTool() PluginTool {
	return PluginTool{
		Name:        builtinWorktreeRenameToolName,
		Description: "Renomeia a branch Git da worktree atual para <type>/<slug> (ex: feat/login-oauth, fix/corrigir-timeout, refactor/parser) e atualiza o título da conversa na Luna.",
		InputSchema: json.RawMessage(`{
			"type": "object",
			"properties": {
				"type": {
					"type": "string",
					"enum": ["feat", "fix", "refactor", "chore", "docs", "test", "perf", "ci", "build", "style"],
					"description": "Tipo da alteração para o prefixo da branch (ex: feat, fix, refactor)."
				},
				"slug": {
					"type": "string",
					"description": "Slug curto em kebab-case descrevendo a feature (ex: login-oauth)."
				},
				"title": {
					"type": "string",
					"description": "Título curto e legível para a conversa na Luna (ex: Login com OAuth)."
				}
			},
			"required": ["type", "slug", "title"]
		}`),
	}
}

var builtinPlugins = []Plugin{
	{
		ID:          BuiltinWorktreePluginID,
		Name:        "Worktree por conversa",
		Version:     "1.1.0",
		Description: "Em projeto Git, a nova conversa já vem com Worktree marcado (cópia e branch só dela; você pode desmarcar). Pedindo em paralelo, abre uma thread por tarefa. Depois do merge na main local, arquiva a conversa e apaga a cópia, com dependências e builds; a branch fica. Arquivo não commitado, ou ignorado que só existe na cópia (um .env editado, um banco local), mantém a cópia.",
		Source:      "oficial",
		Hooks:       []string{"session:create", "prompt"},
		Tools:       []PluginTool{builtinThreadsTool(), builtinWorktreeRenameTool()},
	},
}

func isBuiltinPlugin(id string) bool {
	for _, b := range builtinPlugins {
		if b.ID == id {
			return true
		}
	}
	return false
}

// Enabled reports whether plugin id is turned on (always false in safe mode).
func (p *Plugins) Enabled(id string) bool {
	if p.safe || !pluginID.MatchString(id) {
		return false
	}
	on, err := p.store.Setting("plugin:" + id)
	return err == nil && on == "on"
}

// WorktreeBranchPerRequest reports whether the worktree plugin should instruct
// the agent to create a dedicated branch per request (off until the user asks).
func (p *Plugins) WorktreeBranchPerRequest() bool {
	val, err := p.store.Setting(worktreeBranchPerRequestKey)
	return err == nil && val == "on"
}

// SetWorktreeBranchPerRequest persists the branch-per-request preference.
func (p *Plugins) SetWorktreeBranchPerRequest(on bool) error {
	val := "off"
	if on {
		val = "on"
	}
	return p.store.SetSetting(worktreeBranchPerRequestKey, val)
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
	seen := map[string]bool{}
	for _, b := range builtinPlugins {
		on, err := p.store.Setting("plugin:" + b.ID)
		if err != nil {
			return nil, err
		}
		b.Enabled = on == "on"
		list = append(list, b)
		seen[b.ID] = true
	}
	for _, e := range entries {
		if !e.IsDir() || !pluginID.MatchString(e.Name()) || seen[e.Name()] {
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
		if plugin.Go != "" {
			p.mu.Lock()
			if p.programs[e.Name()] != nil {
				plugin.GoStatus = "running"
			} else {
				plugin.GoStatus = "stopped"
			}
			p.mu.Unlock()
		}
		list = append(list, plugin)
	}
	return list, nil
}

func (p *Plugins) read(id string) (Plugin, error) {
	if info, err := os.Lstat(filepath.Join(p.dir, id)); err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return Plugin{}, errors.New("pasta do plugin inválida")
	}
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
	if len(v.Hooks) > 0 || len(v.Tools) > 0 || len(v.Drivers) > 0 {
		if v.Go == "" {
			return Plugin{}, errors.New("hooks, tools e drivers precisam de um programa em go")
		}
		for _, h := range v.Hooks {
			if h != "prompt" {
				return Plugin{}, fmt.Errorf("hook desconhecido: %s", h)
			}
		}
		seenTools := map[string]bool{}
		for _, tool := range v.Tools {
			if !pluginToolID.MatchString(tool.Name) {
				return Plugin{}, fmt.Errorf("nome de ferramenta inválido: %s", tool.Name)
			}
			if seenTools[tool.Name] {
				return Plugin{}, fmt.Errorf("ferramenta duplicada: %s", tool.Name)
			}
			seenTools[tool.Name] = true
		}
		seenDrivers := map[string]bool{}
		for _, d := range v.Drivers {
			if !pluginID.MatchString(d.ID) || core.IsConversation(d.ID) || core.IsTerminal(d.ID) || strings.HasSuffix(d.ID, "-terminal") {
				return Plugin{}, fmt.Errorf("id de driver inválido ou reservado: %s", d.ID)
			}
			if d.Mode != "" && d.Mode != "acp" {
				return Plugin{}, fmt.Errorf("modo de driver não suportado: %s", d.Mode)
			}
			if seenDrivers[d.ID] {
				return Plugin{}, fmt.Errorf("id de driver duplicado: %s", d.ID)
			}
			seenDrivers[d.ID] = true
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
	if !isBuiltinPlugin(id) {
		if info, err := os.Lstat(filepath.Join(p.dir, id)); err != nil || !info.IsDir() {
			return core.ErrNotFound
		}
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
	p.gen[id]++
	for address := range p.served {
		if strings.HasPrefix(address, "/plugins/"+id+"/") {
			delete(p.served, address)
		}
	}
	delete(p.loaded, id)
	delete(p.manifests, id)
	var subs []*driverSub
	for k, sub := range p.driverSub {
		if sub.pluginID == id {
			subs = append(subs, sub)
			delete(p.driverSub, k)
		}
	}
	running := p.programs[id]
	delete(p.programs, id)
	p.mu.Unlock()
	for _, sub := range subs {
		sub.close()
	}
	if running != nil {
		running.closeWriter()
		running.stop()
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
	if isBuiltinPlugin(id) {
		return PluginCode{}, nil
	}
	if info, err := os.Lstat(filepath.Join(p.dir, id)); err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return PluginCode{}, errors.New("pasta do plugin inválida")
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
	p.mu.Lock()
	myGen := p.gen[id]
	p.mu.Unlock()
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
		onEvent := p.OnEvent
		running, err = startProgram(bin, filepath.Join(p.dir, id), func(event string, data json.RawMessage) {
			if event == "driver.event" {
				p.dispatchDriverEvent(id, data)
				return
			}
			if onEvent != nil {
				onEvent(id, event, data)
			}
		})
		if err != nil {
			return PluginCode{}, err
		}
	}
	p.mu.Lock()
	if p.closed || p.gen[id] != myGen {
		p.mu.Unlock()
		if running != nil {
			running.stop()
		}
		return PluginCode{}, core.ErrNotFound
	}
	for otherID, other := range p.manifests {
		if otherID == id {
			continue
		}
		for _, d := range manifest.Drivers {
			for _, od := range other.Drivers {
				if d.ID == od.ID {
					p.mu.Unlock()
					if running != nil {
						running.stop()
					}
					return PluginCode{}, fmt.Errorf("id de driver duplicado: %s", d.ID)
				}
			}
		}
		for _, t := range manifest.Tools {
			for _, ot := range other.Tools {
				if t.Name == ot.Name {
					p.mu.Unlock()
					if running != nil {
						running.stop()
					}
					return PluginCode{}, fmt.Errorf("ferramenta duplicada: %s", t.Name)
				}
			}
		}
	}
	for k, v := range staged {
		p.served[k] = v
	}
	if running != nil {
		p.programs[id] = running
	}
	p.manifests[id] = manifest
	p.loaded[id] = entry
	p.mu.Unlock()
	for _, d := range manifest.Drivers {
		name := d.Name
		if name == "" {
			name = d.ID
		}
		if err := p.store.EnsureAgent(d.ID, name); err != nil {
			p.forget(id)
			return PluginCode{}, err
		}
	}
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

func validateDataKey(id, key string) (string, error) {
	if !pluginID.MatchString(id) || len(key) > maxPluginDataKey || !pluginDataKey.MatchString(key) {
		return "", core.ErrNotFound
	}
	return pluginDataPrefix + id + ":" + key, nil
}

// GetData returns a plugin-scoped value saved with SetData, or "".
func (p *Plugins) GetData(id, key string) (string, error) {
	storageKey, err := validateDataKey(id, key)
	if err != nil {
		return "", err
	}
	return p.store.Setting(storageKey)
}

// SetData saves a plugin-scoped string (typically JSON) in Luna's SQLite store.
func (p *Plugins) SetData(id, key, value string) error {
	storageKey, err := validateDataKey(id, key)
	if err != nil {
		return err
	}
	if len(value) > maxPluginDataSize {
		return errors.New("dado grande demais para salvar no plugin")
	}
	exists, err := p.store.HasSetting(storageKey)
	if err != nil {
		return err
	}
	if !exists {
		count, err := p.store.CountSettingsByPrefix(pluginDataPrefix + id + ":")
		if err != nil {
			return err
		}
		if count >= maxPluginDataKeys {
			return errors.New("limite de chaves do plugin atingido")
		}
	}
	return p.store.SetSetting(storageKey, value)
}
