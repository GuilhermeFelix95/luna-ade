package acp

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenCodeOffersOnlyTheProvidersOfTheUsersConfig(t *testing.T) {
	content := func(file, config string) string {
		t.Helper()
		home := t.TempDir()
		if file != "" {
			dir := filepath.Join(home, ".config", "opencode")
			if err := os.MkdirAll(dir, 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, file), []byte(config), 0o600); err != nil {
				t.Fatal(err)
			}
		}
		for _, v := range OpenCodeEnv([]string{"HOME=" + home}, false) {
			if c, ok := strings.CutPrefix(v, "OPENCODE_CONFIG_CONTENT="); ok {
				t.Logf("%s %q -> %s", file, config, c)
				return c
			}
		}
		t.Fatal("no config content")
		return ""
	}
	const want = `"enabled_providers":["meu","openkodo"]`
	for file, config := range map[string]string{
		"opencode.json": `{"provider":{"openkodo":{"options":{"baseURL":"https://x/v1"}},"meu":{}}}`,
		"opencode.jsonc": `{
			// comentário
			"provider": {"openkodo": {"name": "a // não é comentário"}, /* outro */ "meu": {},},
		}`,
	} {
		if got := content(file, config); !strings.Contains(got, want) {
			t.Errorf("%s: %s", file, got)
		}
	}
	for name, config := range map[string]string{
		"no provider":   `{"model":"a/b"}`,
		"user's filter": `{"provider":{"meu":{}},"enabled_providers":["openai"]}`,
		"unreadable":    `{`,
	} {
		if got := content("opencode.json", config); strings.Contains(got, "enabled_providers") {
			t.Errorf("%s: %s", name, got)
		}
	}
	if got := content("", ""); strings.Contains(got, "enabled_providers") {
		t.Errorf("no config: %s", got)
	}
}
