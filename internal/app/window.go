package app

import (
	"log"
	"os"
	"strconv"
	"sync/atomic"
	"time"

	"luna/internal/store/sqlite"
)

// Window receives UI lifecycle notices and keeps how it was laid out.
type Window struct {
	store *sqlite.Store
	// OnReady, if set, is called after the first paint.
	OnReady func()
	// OnQuit closes the app without asking again.
	OnQuit  func()
	unsaved atomic.Bool
}

// SetUnsaved says whether files are being edited and not saved.
func (w *Window) SetUnsaved(unsaved bool) { w.unsaved.Store(unsaved) }

// HoldsClose says whether closing must be confirmed first.
//
//wails:ignore
func (w *Window) HoldsClose() bool { return w.unsaved.Load() }

// Quit closes the app, giving up what was not saved.
func (w *Window) Quit() {
	w.unsaved.Store(false)
	if w.OnQuit != nil {
		w.OnQuit()
	}
}

// NewWindow binds the window.
func NewWindow(store *sqlite.Store) *Window { return &Window{store: store} }

// Layout says which side bars are collapsed, the width of the right one (zero:
// the UI's default) and which floating cards were minimized.
type Layout struct {
	Left     bool `json:"left"`
	Right    bool `json:"right"`
	Width    int  `json:"width"`
	HidePlan bool `json:"hidePlan"`
}

// open is what a side bar the user opened is stored as: both start collapsed.
const open = "open"

// hidden is what a minimized card is stored as: both start shown.
const hidden = "hidden"

// Layout returns the side bars as the user left them.
func (w *Window) Layout() (Layout, error) {
	var values [4]string
	for i, key := range []string{"left_bar", "right_bar", "right_width", "plan_card"} {
		var err error
		if values[i], err = w.store.Setting(key); err != nil {
			return Layout{}, err
		}
	}
	width, _ := strconv.Atoi(values[2]) // unset or unreadable: the default
	return Layout{
		Left: values[0] != open, Right: values[1] != open, Width: width,
		HidePlan: values[3] == hidden,
	}, nil
}

// SetLayout remembers them.
func (w *Window) SetLayout(layout Layout) error {
	state := func(collapsed bool) string {
		if collapsed {
			return "collapsed"
		}
		return open
	}
	card := func(hide bool) string {
		if hide {
			return hidden
		}
		return open
	}
	for key, value := range map[string]string{
		"left_bar":    state(layout.Left),
		"right_bar":   state(layout.Right),
		"right_width": strconv.Itoa(layout.Width),
		"plan_card":   card(layout.HidePlan),
	} {
		if err := w.store.SetSetting(key, value); err != nil {
			return err
		}
	}
	return nil
}

// Choices is what the user last picked, proposed again next time. Empty: the
// UI's defaults.
type Choices struct {
	Agent    string `json:"agent"`
	AllowAll bool   `json:"allowAll"`
	Tab      string `json:"tab"` // of the right panel
}

// allowAllChoice is what "Permitir tudo" is stored as: unknown nonempty values ask.
const allowAllChoice = "all"

// Choices returns them.
func (w *Window) Choices() (Choices, error) {
	var values [3]string
	for i, key := range []string{"new_agent", "new_permission", "panel_tab"} {
		var err error
		if values[i], err = w.store.Setting(key); err != nil {
			return Choices{}, err
		}
	}
	return Choices{values[0], values[1] == "" || values[1] == allowAllChoice, values[2]}, nil
}

// SetChoices remembers them.
func (w *Window) SetChoices(choices Choices) error {
	permission := "ask"
	if choices.AllowAll {
		permission = allowAllChoice
	}
	for key, value := range map[string]string{
		"new_agent":      choices.Agent,
		"new_permission": permission,
		"panel_tab":      choices.Tab,
	} {
		if err := w.store.SetSetting(key, value); err != nil {
			return err
		}
	}
	return nil
}

// How new sessions open: a conversation, or the CLI in a terminal.
const (
	openAsChat     = "chat"
	openAsTerminal = "term"
)

// OpenAs returns the user's choice for new sessions.
func (w *Window) OpenAs() (string, error) {
	value, err := w.store.Setting("open_as")
	if value != openAsTerminal {
		value = openAsChat
	}
	return value, err
}

// SetOpenAs remembers it; anything but the terminal means conversations.
func (w *Window) SetOpenAs(value string) error {
	if value != openAsTerminal {
		value = openAsChat
	}
	return w.store.SetSetting("open_as", value)
}

// Ready is called after the first paint. With LUNA_MEASURE set it logs the
// time, for scripts/measure.sh.
func (w *Window) Ready() {
	if w.OnReady != nil {
		w.OnReady()
	}
	if os.Getenv("LUNA_MEASURE") != "" {
		log.Printf("measure: ready_unix_ms=%d", time.Now().UnixMilli())
	}
}

// Notices says whether the system's notices are on; they are unless turned off.
func (w *Window) Notices() (bool, error) {
	value, err := w.store.Setting("notify")
	return value != noticesOff, err
}

// SetNotices turns them on or off.
func (w *Window) SetNotices(on bool) error {
	value := open
	if !on {
		value = noticesOff
	}
	return w.store.SetSetting("notify", value)
}

// NotifySound says whether Luna plays a chime on notifications; on by default.
func (w *Window) NotifySound() (bool, error) {
	value, err := w.store.Setting(notifySoundKey)
	return value != noticesOff, err
}

// SetNotifySound turns notification sounds on or off.
func (w *Window) SetNotifySound(on bool) error {
	value := open
	if !on {
		value = noticesOff
	}
	return w.store.SetSetting(notifySoundKey, value)
}

// SetAutoSteps mirrors the floating steps card setting, so the agent is asked
// to publish its steps while it is on.
func (w *Window) SetAutoSteps(on bool) error {
	value := open
	if !on {
		value = noticesOff
	}
	return w.store.SetSetting("auto_steps", value)
}

// PlanAutoImplement reports whether Planejamento proceeds directly to implementation after the plan.
func (w *Window) PlanAutoImplement() (bool, error) {
	value, err := w.store.Setting("plan_auto_implement")
	return value != noticesOff, err
}

// SetPlanAutoImplement toggles whether Planejamento implements automatically after the plan.
func (w *Window) SetPlanAutoImplement(on bool) error {
	value := open
	if !on {
		value = noticesOff
	}
	return w.store.SetSetting("plan_auto_implement", value)
}
