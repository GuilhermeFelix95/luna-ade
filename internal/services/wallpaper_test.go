package services

import (
	"os"
	"path/filepath"
	"testing"

	"luna/internal/store/sqlite"
)

func TestAThemeServesItsWallpaperAndNoOtherImage(t *testing.T) {
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	dir := t.TempDir()
	write := func(name, text string) {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("floresta/plugin.json", `{"themes":[{"id":"m","name":"M","file":"t.css","wallpaper":"art/fundo.png"}]}`)
	write("floresta/t.css", ":root{}")
	write("floresta/art/fundo.png", "\x89PNG\r\n\x1a\nfundo")
	write("floresta/outra.png", "\x89PNG\r\n\x1a\noutra")
	write("ruim/plugin.json", `{"themes":[{"id":"r","name":"R","file":"t.css","wallpaper":"t.css"}]}`)
	write("ruim/t.css", ":root{}")

	plugins := NewPlugins(store, dir, false)
	list, err := plugins.List()
	byID := map[string]Plugin{}
	for _, item := range list {
		byID[item.ID] = item
	}
	if err != nil || len(list) != len(builtinPlugins)+2 || byID["floresta"].Error != "" || byID["ruim"].Error == "" {
		t.Fatalf("list %+v %v", list, err)
	}
	if err := plugins.SetEnabled("floresta", true); err != nil {
		t.Fatal(err)
	}
	code, err := plugins.Load("floresta")
	if err != nil {
		t.Fatal(err)
	}
	if data, ok := plugins.Served(code.Base + "art/fundo.png"); !ok || string(data) != "\x89PNG\r\n\x1a\nfundo" {
		t.Fatal("wallpaper not served")
	}
	if _, ok := plugins.Served(code.Base + "outra.png"); ok {
		t.Fatal("an image no theme asks for was served")
	}
}
