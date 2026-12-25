package services

import (
	_ "embed"
	"slices"
	"strings"

	"luna/internal/core"
)

// pluginCommand is the @ command Luna itself brings (specs/plugins.md).
const pluginCommand = "luna-plugin"

//go:embed plugin-guide.md
var pluginGuide string

// WithBuiltins puts Luna's own commands ahead of the agent's.
func WithBuiltins(commands []core.Command) []core.Command {
	own := []core.Command{
		{Name: pluginCommand, Description: "Criar um plugin para a Luna"},
		{Name: promptSystemCommand, Description: "Engenharia enxuta e eficiente (lite, full, ultra)"},
		{Name: visualsCommand, Description: "Design, estados, sistema visual e autocrítica"},
		{Name: browserCommand, Description: "Controlar o seu navegador"},
		{Name: questionCommand, Description: "Modo planejamento: alinha decisões em rodadas antes de codar"},
	}
	rest := slices.DeleteFunc(slices.Clone(commands), func(c core.Command) bool {
		return c.Name == pluginCommand || c.Name == promptSystemCommand || c.Name == visualsCommand || c.Name == browserCommand || c.Name == questionCommand || c.Name == questionLegacyAlias
	})
	return append(own, rest...)
}

// mentions says the message asks for one of Luna's own commands.
func mentions(typed, name string) bool {
	if name == questionCommand {
		if strings.Contains(typed, "/"+questionCommand) || strings.Contains(typed, "/"+questionLegacyAlias) || strings.Contains(typed, "@"+questionLegacyAlias) {
			return true
		}
	}
	for _, m := range mention.FindAllStringSubmatch(typed, -1) {
		if strings.TrimRight(m[2], ".:") == name {
			return true
		}
	}
	return false
}

// withGuide sends a guide along with a message that asks for one of Luna's
// commands. What was typed is what the conversation keeps.
func (s *Sessions) withGuide(typed, sent string) string {
	if s.PluginDir != "" && mentions(typed, pluginCommand) {
		sent += "\n\n" + strings.ReplaceAll(pluginGuide, "{{dir}}", s.PluginDir)
	}
	if s.officialEnabled(promptSystemCommand) && mentions(typed, promptSystemCommand) {
		lvl := defaultPromptSystemLvl
		if s.store != nil {
			if saved, err := s.store.Setting(promptSystemLevelKey); err == nil {
				lvl = normalizePromptSystemLevel(saved)
			}
		}
		sent += "\n\n" + promptSystemText(lvl)
	}
	if s.officialEnabled(visualsCommand) && mentions(typed, visualsCommand) {
		sent += "\n\n" + visualsGuide
	}
	if s.Browser != nil && s.officialEnabled(browserCommand) && mentions(typed, browserCommand) {
		sent += "\n\n" + browserGuide
	}
	if s.officialEnabled(questionCommand) && mentions(typed, questionCommand) {
		sent += "\n\n" + s.effectiveQuestionGuide()
	}
	return sent
}
