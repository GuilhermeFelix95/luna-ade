package app

import (
	"log"
	"os"
	"strconv"
	"time"

	"luna/internal/store/sqlite"
)

// Window receives UI lifecycle notices and keeps how it was laid out.
type Window struct{ store *sqlite.Store }

// NewWindow binds the window.
func NewWindow(store *sqlite.Store) *Window { return &Window{store} }

// Layout says which side bars are collapsed.
type Layout struct {
	Left  bool `json:"left"`
	Right bool `json:"right"`
}

// Layout returns the side bars as the user left them.
func (w *Window) Layout() (Layout, error) {
	left, err := w.store.Setting("left_collapsed")
	if err != nil {
		return Layout{}, err
	}
	right, err := w.store.Setting("right_collapsed")
	return Layout{left == "true", right == "true"}, err
}

// SetLayout remembers them.
func (w *Window) SetLayout(layout Layout) error {
	if err := w.store.SetSetting("left_collapsed", strconv.FormatBool(layout.Left)); err != nil {
		return err
	}
	return w.store.SetSetting("right_collapsed", strconv.FormatBool(layout.Right))
}

// Ready is called after the first paint. With LUNA_MEASURE set it logs the
// time, for scripts/measure.sh.
func (*Window) Ready() {
	if os.Getenv("LUNA_MEASURE") != "" {
		log.Printf("measure: ready_unix_ms=%d", time.Now().UnixMilli())
	}
}
