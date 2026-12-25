package services

import (
	_ "embed"
	"errors"
)

var errInvalidPluginID = errors.New("plugin oficial desconhecido")

const (
	promptSystemCommand = "luna-prompt-system"
	visualsCommand      = "luna-visuals"

	officialPluginPrefix = "official-plugin:"
)

//go:embed prompt-system-guide.md
var promptSystemGuide string

//go:embed visuals-guide.md
var visualsGuide string

// OfficialPlugin describes one of Luna's built-in official plugins.
// The four official plugins are intentionally separate from @luna-plugin and
// from user-installed plugins in the plugins directory.
type OfficialPlugin struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Command     string `json:"command"`
	Description string `json:"description"`
	Enabled     bool   `json:"enabled"`
}

var officialCatalog = []OfficialPlugin{
	{
		ID:          promptSystemCommand,
		Name:        "Prompt System",
		Command:     "@" + promptSystemCommand,
		Description: "Diretriz enxuta para reutilizar código, evitar over-engineering e manter testes",
	},
	{
		ID:          visualsCommand,
		Name:        "Visuals",
		Command:     "@" + visualsCommand,
		Description: "Design, estados, exploração, sistema visual e autocrítica antes de entregar",
	},
	{
		ID:          browserCommand,
		Name:        "Navegador",
		Command:     "@" + browserCommand,
		Description: "Acesso ao navegador do usuário via MCP (BrowserOS neo)",
	},
	{
		ID:          questionCommand,
		Name:        "Planejamento",
		Command:     "@" + questionCommand,
		Description: "Entrevista estruturada com seletor interativo antes de implementar",
	},
}

// isValidOfficialPlugin reports whether id belongs to the 4 official plugins.
func isValidOfficialPlugin(id string) bool {
	for _, p := range officialCatalog {
		if p.ID == id {
			return true
		}
	}
	return false
}

// OfficialPlugins returns the 4 official plugins with their persisted state.
func (p *Plugins) OfficialPlugins() ([]OfficialPlugin, error) {
	out := make([]OfficialPlugin, 0, len(officialCatalog))
	for _, item := range officialCatalog {
		val, err := p.store.Setting(officialPluginPrefix + item.ID)
		if err != nil {
			return nil, err
		}
		item.Enabled = val != "off"
		out = append(out, item)
	}
	return out, nil
}

// SetOfficialEnabled turns an official plugin on or off.
func (p *Plugins) SetOfficialEnabled(id string, on bool) error {
	if !isValidOfficialPlugin(id) {
		return errInvalidPluginID
	}
	val := "off"
	if on {
		val = "on"
	}
	return p.store.SetSetting(officialPluginPrefix+id, val)
}

// promptSystemForSessions reads whether luna-prompt-system is enabled and returns
// its prompt and cache key. Returns ("", "") when disabled.
func (s *Sessions) promptSystemForSessions() (string, string) {
	if s.store == nil {
		return "", ""
	}
	val, err := s.store.Setting(officialPluginPrefix + promptSystemCommand)
	if err != nil || val == "off" {
		return "", ""
	}
	return promptSystemGuide, promptSystemCommand
}

func (s *Sessions) officialEnabled(id string) bool {
	if s.store == nil {
		return true
	}
	val, err := s.store.Setting(officialPluginPrefix + id)
	if err != nil {
		return true
	}
	return val != "off"
}
