package app

import (
	"context"
	"log"
	"strings"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"

	"luna/internal/services"
	"luna/internal/store/sqlite"
)

// Opened asks the UI to show a session: its notice was clicked.
type Opened struct {
	SessionID string `json:"sessionId"`
}

// NoticeSound asks the UI to play Luna's chime for a notification.
type NoticeSound struct {
	Kind string `json:"kind"`
}

const (
	noticesOff     = "off"
	notifySoundKey = "notify_sound"
)

var cliNames = map[string]string{
	"claude": "Claude", "codex": "Codex", "opencode": "OpenCode", "antigravity": "Antigravity", "luna": "Luna",
}

// Notifier shows the system's notices while Luna is not in focus. It has no
// method for the UI: what it shows is decided here.
type Notifier struct {
	system *notifications.NotificationService
	store  *sqlite.Store
	// Window is the one to look at, and to bring back.
	Window application.Window
	ready  atomic.Bool
}

// NewNotifier returns the notices' service.
func NewNotifier(store *sqlite.Store) *Notifier {
	return &Notifier{system: notifications.New(), store: store}
}

// ServiceStartup connects to the system; without it Luna runs with no notices.
func (n *Notifier) ServiceStartup(ctx context.Context, options application.ServiceOptions) error {
	if err := n.system.ServiceStartup(ctx, options); err != nil {
		log.Printf("notices off: %v", err)
		return nil
	}
	n.system.OnNotificationResponse(func(result notifications.NotificationResult) {
		r := result.Response
		if result.Error != nil || r.ActionIdentifier != notifications.DefaultActionIdentifier {
			return
		}
		application.Get().Event.Emit("session.open", Opened{r.ID})
		n.Window.UnMinimise()
		n.Window.Show()
		n.Window.Focus()
	})
	n.ready.Store(true)
	return nil
}

// ServiceShutdown stops the notices: processes ended by quitting are not news.
func (n *Notifier) ServiceShutdown() error {
	if !n.ready.Swap(false) {
		return nil
	}
	return n.system.ServiceShutdown()
}

// Notify shows the notice, unless the user turned them off or is looking. It
// returns at once: asking the window goes through the main thread.
//
//wails:ignore
func (n *Notifier) Notify(notice services.Notice) {
	go n.send(notice)
}

func (n *Notifier) send(notice services.Notice) {
	if !n.ready.Load() || n.Window.IsFocused() {
		return
	}
	if value, err := n.store.Setting("notify"); err != nil || value == noticesOff {
		return
	}
	title, body := noticeText(notice)
	// One per session: a new one takes the place of the last.
	err := n.system.SendNotification(notifications.NotificationOptions{
		ID: notice.SessionID, Title: title, Body: body,
	})
	if err != nil {
		log.Printf("notice: %v", err)
	}
	if sound, err := n.store.Setting(notifySoundKey); err == nil && sound != noticesOff {
		if app := application.Get(); app != nil {
			app.Event.Emit("notify.sound", NoticeSound{Kind: notice.Kind})
		}
	}
}

// noticeText writes the notice. The body is escaped: the desktop reads markup
// in it.
func noticeText(n services.Notice) (title, body string) {
	agent, _, _ := strings.Cut(n.AgentID, "-")
	cli, project := cliNames[agent], n.Project
	if project == "" {
		project = "Sem projeto"
	}
	what := map[string]string{
		services.NoticeDone:  cli + " terminou",
		services.NoticeAsk:   cli + " pede permissão",
		services.NoticeError: cli + " parou com um erro",
		services.NoticeExit:  "A CLI encerrou",
	}[n.Kind]
	escape := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	return n.Title, escape.Replace(what + " · " + project)
}
