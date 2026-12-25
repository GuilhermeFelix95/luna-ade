package app

import (
	"regexp"
	"strconv"
	"strings"
)

// Panes are the sessions side by side in the window, and which has the focus. A
// key is a session's id or, for one not yet started, its project's.
type Panes struct {
	Keys  []string `json:"keys"`
	Focus int      `json:"focus"`
}

const maxPanes = 4

var paneKey = regexp.MustCompile(`^(-|[0-9a-f]{1,32})(~[0-9])?$`)

// Panes returns the grid as it was left; empty for a single session.
func (w *Window) Panes() (Panes, error) {
	keys, err := w.store.Setting("panes")
	if err != nil || keys == "" {
		return Panes{Keys: []string{}}, err
	}
	focus, err := w.store.Setting("pane_focus")
	if err != nil {
		return Panes{Keys: []string{}}, err
	}
	at, _ := strconv.Atoi(focus) // none saved: the first
	return Panes{Keys: validPanes(strings.Split(keys, ",")), Focus: at}, nil
}

// SetPanes remembers the grid.
func (w *Window) SetPanes(panes Panes) error {
	if err := w.store.SetSetting("panes", strings.Join(validPanes(panes.Keys), ",")); err != nil {
		return err
	}
	return w.store.SetSetting("pane_focus", strconv.Itoa(panes.Focus))
}

// validPanes drops what is not a key and what passes the fourth.
func validPanes(keys []string) []string {
	valid := []string{}
	for _, key := range keys {
		if len(valid) < maxPanes && paneKey.MatchString(key) {
			valid = append(valid, key)
		}
	}
	return valid
}
