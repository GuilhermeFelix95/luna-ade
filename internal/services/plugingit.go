package services

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"luna/internal/core"
	"luna/internal/git"
)

const sourceSetting = "plugin-source:" // + plugin id: where it was downloaded from

var (
	// git@host:user/repo, with nothing a command line would read as an option.
	scpAddress = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._-]*@[A-Za-z0-9][A-Za-z0-9.-]*:[A-Za-z0-9._~][A-Za-z0-9._~/-]*$`)
	commitHash = regexp.MustCompile(`^[0-9a-f]{40,64}$`)
	notInID    = regexp.MustCompile(`[^a-z0-9-]+`)
)

// PluginUpdate is what a downloaded plugin has waiting.
type PluginUpdate struct {
	Commits []string `json:"commits"` // newest first, empty when up to date
	Target  string   `json:"target"`  // the commit they lead to
}

func pluginAddress(address string) bool {
	if scpAddress.MatchString(address) {
		return true
	}
	u, err := url.Parse(address)
	if err != nil || u.Host == "" || strings.HasPrefix(u.Host, "-") || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	switch u.Scheme {
	case "https":
		return u.User == nil
	case "ssh":
		_, password := u.User.Password()
		return !password
	}
	return false
}

// Install downloads a plugin, turned off. Nothing of it is built or run.
func (p *Plugins) Install(address string) error {
	address = strings.TrimSpace(address)
	if !pluginAddress(address) {
		return errors.New("use um endereço https:// ou git@servidor:repositório, sem senha")
	}
	name := strings.TrimSuffix(strings.TrimRight(address, "/"), ".git")
	name = name[strings.LastIndexAny(name, "/:")+1:]
	id := strings.Trim(notInID.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if !pluginID.MatchString(id) {
		return fmt.Errorf("o nome %q não serve para um plugin", name)
	}
	dir, err := p.Dir()
	if err != nil {
		return err
	}
	target := filepath.Join(dir, id)
	if _, err := os.Lstat(target); err == nil {
		return fmt.Errorf("já existe um plugin em %s", target)
	}
	// Downloaded aside: a failure leaves nothing that would be listed.
	tmp, err := os.MkdirTemp(dir, ".baixando-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(tmp) }()
	if _, err := git.Plugin(dir, "clone", "--no-recurse-submodules", "--", address, tmp); err != nil {
		return fmt.Errorf("não foi possível baixar: %w", err)
	}
	if info, err := os.Lstat(filepath.Join(tmp, "plugin.json")); err != nil || !info.Mode().IsRegular() {
		return errors.New("o repositório não tem um plugin.json: não é um plugin")
	}
	// A plugin of the same name may have been on before being removed.
	if err := p.store.SetSetting("plugin:"+id, ""); err != nil {
		return err
	}
	if err := p.store.SetSetting(sourceSetting+id, address); err != nil {
		return err
	}
	return os.Rename(tmp, target)
}

func (p *Plugins) source(id string) (dir, address string, err error) {
	if !pluginID.MatchString(id) {
		return "", "", core.ErrNotFound
	}
	address, err = p.store.Setting(sourceSetting + id)
	if err != nil || address == "" {
		return "", "", errors.Join(core.ErrNotFound, err)
	}
	dir = filepath.Join(p.dir, id)
	if info, err := os.Lstat(filepath.Join(dir, ".git")); err != nil || !info.IsDir() {
		return "", "", core.ErrNotFound
	}
	return dir, address, nil
}

// CheckUpdate downloads what is new, without applying it.
func (p *Plugins) CheckUpdate(id string) (PluginUpdate, error) {
	none := PluginUpdate{Commits: []string{}}
	dir, address, err := p.source(id)
	if err != nil {
		return none, err
	}
	if _, err := git.Plugin(dir, "fetch", "--no-recurse-submodules", "--", address, "HEAD"); err != nil {
		return none, fmt.Errorf("não foi possível baixar: %w", err)
	}
	log, err := git.Plugin(dir, "log", "--max-count=30", "--format=%h %s", "HEAD..FETCH_HEAD")
	if err != nil || log == "" {
		return none, err
	}
	target, err := git.Plugin(dir, "rev-parse", "FETCH_HEAD")
	if err != nil {
		return none, err
	}
	return PluginUpdate{strings.Split(log, "\n"), target}, nil
}

// Update moves the plugin to the commit the user confirmed, never over changes
// made by hand.
func (p *Plugins) Update(id, target string) error {
	dir, _, err := p.source(id)
	if err != nil {
		return err
	}
	if !commitHash.MatchString(target) {
		return core.ErrNotFound
	}
	changed, err := git.Plugin(dir, "status", "--porcelain", "--untracked-files=no")
	if err != nil {
		return err
	}
	if changed != "" {
		return errors.New("o plugin foi alterado à mão: não atualizei, para não apagar suas mudanças")
	}
	if _, err := git.Plugin(dir, "merge", "--ff-only", target); err != nil {
		return fmt.Errorf("não foi possível atualizar, o plugin foi alterado à mão: %w", err)
	}
	p.forget(id)
	return nil
}
