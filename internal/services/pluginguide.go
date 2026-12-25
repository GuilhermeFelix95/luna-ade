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
		{Name: browserCommand, Description: "Controlar o seu navegador"},
		{Name: questionCommand, Description: "Alinhar decisões com perguntas interativas"},
	}
	rest := slices.DeleteFunc(slices.Clone(commands), func(c core.Command) bool {
		return c.Name == pluginCommand || c.Name == browserCommand || c.Name == questionCommand
	})
	return append(own, rest...)
}

// mentions says the message asks for one of Luna's own commands.
func mentions(typed, name string) bool {
	if name == questionCommand && strings.Contains(typed, "/"+questionCommand) {
		return true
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
	if s.Browser != nil && mentions(typed, browserCommand) {
		sent += "\n\n" + browserGuide
	}
	if mentions(typed, questionCommand) {
		sent += "\n\n" + questionGuide
	}
	return sent
}
