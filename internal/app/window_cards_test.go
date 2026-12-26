package app

import (
	"path/filepath"
	"testing"

	"luna/internal/store/sqlite"
)

func TestMinimizedCardsAreRemembered(t *testing.T) {
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	w := NewWindow(store)
	for _, want := range []Layout{
		{Left: true, Right: true, HideChanges: true},
		{Left: true, Right: true, HidePlan: true},
		{Left: true, Right: true},
	} {
		if err := w.SetLayout(want); err != nil {
			t.Fatal(err)
		}
		got, err := NewWindow(store).Layout()
		t.Logf("layout %+v", got)
		if err != nil || got != want {
			t.Fatalf("got %+v, %v; want %+v", got, err, want)
		}
	}
}
