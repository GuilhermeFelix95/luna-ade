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
	rest := slices.DeleteFunc(slices.Clone(commands), func(c core.Command) bool { return c.Name == pluginCommand })
	return append([]core.Command{{Name: pluginCommand, Description: "Criar um plugin para a Luna"}}, rest...)
}

// withGuide sends the plugin guide along with a message that asks for it. What
// was typed is what the conversation keeps.
func (s *Sessions) withGuide(typed, sent string) string {
	if s.PluginDir == "" {
		return sent
	}
	for _, m := range mention.FindAllStringSubmatch(typed, -1) {
		if strings.TrimRight(m[2], ".:") == pluginCommand {
			return sent + "\n\n" + strings.ReplaceAll(pluginGuide, "{{dir}}", s.PluginDir)
		}
	}
	return sent
}
