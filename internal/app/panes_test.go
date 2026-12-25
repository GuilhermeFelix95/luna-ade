package app

import (
	"path/filepath"
	"slices"
	"testing"

	"luna/internal/store/sqlite"
)

func TestPanesAreRememberedAndChecked(t *testing.T) {
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	w := NewWindow(store)
	if empty, err := w.Panes(); err != nil || len(empty.Keys) != 0 {
		t.Fatalf("%+v %v", empty, err)
	}
	keys := []string{"0123456789abcdef", "../x", "-", "a1~2", "bb", "cc"}
	if err := w.SetPanes(Panes{Keys: keys, Focus: 2}); err != nil {
		t.Fatal(err)
	}
	got, err := w.Panes()
	want := []string{"0123456789abcdef", "-", "a1~2", "bb"}
	if err != nil || !slices.Equal(got.Keys, want) || got.Focus != 2 {
		t.Errorf("%+v %v", got, err)
	}
}
