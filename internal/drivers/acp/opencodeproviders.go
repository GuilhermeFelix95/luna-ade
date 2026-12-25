package acp

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// openCodeProviders are the providers the user declared in OpenCode's global
// configuration, or nil: OpenCode also offers every other one it can reach. Only
// their names are taken; the file may hold keys.
func openCodeProviders(env []string) []string {
	vars := map[string]string{}
	for _, v := range env {
		name, value, _ := strings.Cut(v, "=")
		vars[name] = value
	}
	dir := vars["XDG_CONFIG_HOME"]
	if !filepath.IsAbs(dir) {
		home := vars["HOME"]
		if home == "" {
			home = vars["USERPROFILE"]
		}
		if home == "" {
			home, _ = os.UserHomeDir()
		}
		dir = filepath.Join(home, ".config")
	}
	declared := map[string]bool{}
	for _, file := range []string{"config.json", "opencode.json", "opencode.jsonc"} {
		data, err := os.ReadFile(filepath.Join(dir, "opencode", file))
		if err != nil {
			continue
		}
		var config struct {
			Provider map[string]json.RawMessage `json:"provider"`
			Enabled  []string                   `json:"enabled_providers"`
		}
		// The user's own filter stands; an unreadable file filters nothing.
		if json.Unmarshal(plainJSON(data), &config) != nil || config.Enabled != nil {
			return nil
		}
		for name := range config.Provider {
			declared[name] = true
		}
	}
	return slices.Sorted(maps.Keys(declared))
}

// Strings are matched first, so that what looks like a comment inside one stays.
var (
	comments       = regexp.MustCompile(`("(?:\\.|[^"\\])*")|//[^\n]*|(?s:/\*.*?\*/)`)
	trailingCommas = regexp.MustCompile(`("(?:\\.|[^"\\])*")|,(\s*[}\]])`)
)

// plainJSON turns JSON with comments and trailing commas into JSON.
func plainJSON(data []byte) []byte {
	return trailingCommas.ReplaceAll(comments.ReplaceAll(data, []byte("$1")), []byte("$1$2"))
}
