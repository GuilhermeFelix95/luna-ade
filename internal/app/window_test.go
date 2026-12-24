package app

import (
	"path/filepath"
	"testing"

	"luna/internal/store/sqlite"
)

func TestSideBarsStartCollapsedAndAreRemembered(t *testing.T) {
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	w := NewWindow(store)
	expect := func(want Layout) {
		t.Helper()
		got, err := w.Layout()
		t.Logf("layout %+v", got)
		if err != nil || got != want {
			t.Fatalf("got %+v, %v; want %+v", got, err, want)
		}
	}
	expect(Layout{Left: true, Right: true})
	if err := w.SetLayout(Layout{Right: true, Width: 420}); err != nil {
		t.Fatal(err)
	}
	expect(Layout{Right: true, Width: 420})
}
