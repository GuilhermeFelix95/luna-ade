// Command luna is the desktop app.
package main

import (
	_ "embed"
	"encoding/json"
	"log"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"runtime/debug"
	"slices"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"luna/frontend"
	"luna/internal/agent"
	"luna/internal/app"
	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/native"
	"luna/internal/services"
	"luna/internal/store/sqlite"
)

// version is set when a release is built; empty in a copy built from the code.
var version string

// updatesKey is the public key releases are signed with.
//
//go:embed updates.pub
var updatesKey []byte

func main() {
	debug.SetMemoryLimit(96 << 20)
	preparePlatform()
	self := core.IdentityOf(version)
	var window *application.WebviewWindow
	var plugins *services.Plugins
	var images string // where the pictures sent by the agents are kept
	// New exits here if Luna is already open, before the database is touched.
	wails := application.New(application.Options{
		Name: self.Name,
		// The desktop finds the icon by this id (packaging/*.desktop).
		Linux: application.LinuxOptions{ApplicationID: self.ID},
		// Debug logs of Wails include call arguments, such as the API key.
		LogLevel: slog.LevelInfo,
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(frontend.Assets),
			Middleware: func(next http.Handler) http.Handler {
				withPlugins := app.ServePlugins(func(address string) ([]byte, bool) {
					if plugins == nil {
						return nil, false
					}
					return plugins.Served(address)
				})(next)
				return app.ServeImages(func() string { return images })(withPlugins)
			},
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: self.ID,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				if window != nil {
					window.Focus()
				}
			},
		},
	})

	data, err := dataDir(self.Folder)
	if err != nil {
		log.Fatal(err)
	}
	store, err := sqlite.Open(filepath.Join(data, "luna.db"))
	if err != nil {
		log.Fatal(err)
	}
	defer func() { _ = store.Close() }()
	paths := services.NewPaths(store)
	providers := agent.NewProviders(store)
	images = filepath.Join(data, "images")
	plugins = services.NewPlugins(store, filepath.Join(data, "plugins"), slices.Contains(os.Args[1:], "--no-plugins"))
	plugins.OnEvent = func(pluginID, event string, data json.RawMessage) {
		var payload any = nil
		_ = json.Unmarshal(data, &payload)
		wails.Event.Emit("plugin.event", map[string]any{
			"pluginId": pluginID,
			"event":    event,
			"data":     payload,
		})
	}
	defer plugins.Close()
	sessions, err := services.NewSessions(store, services.Agents{
		CLIs: map[string]drivers.Driver{
			core.AgentClaudeTerminal:      app.CLI{Paths: paths, Program: services.ProgramClaude},
			core.AgentCodexTerminal:       app.CLI{Paths: paths, Program: services.ProgramCodex},
			core.AgentOpenCodeTerminal:    app.CLI{Paths: paths, Program: services.ProgramOpenCode},
			core.AgentAntigravityTerminal: app.CLI{Paths: paths, Program: services.ProgramAntigravity},
		},
		Shell: app.Shell(),
		Chats: map[string]drivers.Converser{
			core.AgentLuna:      native.Driver{Registry: providers, Store: store, PluginTools: plugins.AgentTools},
			core.AgentClaudeACP: app.ClaudeChat{Paths: paths},
			core.AgentCodex:     app.CodexChat{Paths: paths},
			core.AgentOpenCode:  app.OpenCodeChat{Paths: paths},

			core.AgentAntigravity: app.AntigravityChat{Paths: paths},
		},
	}, app.Events{}, filepath.Join(data, "worktrees"))
	if err != nil {
		log.Fatal(err)
	}
	sessions.PluginDir = filepath.Join(data, "plugins")
	sessions.Plugins = plugins
	plugins.SetWorktreeRenamer(sessions.RenameWorktree)
	plugins.SetThreadCreator(sessions.CreateThreads)
	sessions.ImageDir = images
	if err := sessions.ClearAttachments(); err != nil {
		log.Fatal(err)
	}
	home, err := os.UserHomeDir()
	if err != nil {
		log.Fatal(err)
	}
	sessions.Browser = services.NewBrowser(store, home)
	sessions.Home = home
	wails.RegisterService(application.NewService(app.NewProjects(services.NewProjects(store))))
	conversations := app.NewSessions(sessions, paths)
	wails.RegisterService(application.NewService(conversations))
	wails.RegisterService(application.NewService(app.NewSettings(paths, providers)))
	wails.RegisterService(application.NewService(app.NewAPIProviders(providers, sessions)))
	wails.RegisterService(application.NewService(app.NewUsage(paths, providers)))
	wails.RegisterService(application.NewService(app.NewPlugins(plugins)))
	wails.RegisterService(application.NewService(app.NewBrowser(sessions.Browser)))
	wails.RegisterService(application.NewService(app.NewUpdates(services.NewUpdates(paths, sessions))))
	voice := services.NewVoice(store, filepath.Join(data, "voice"))
	defer voice.Close()
	voice.OnProgress = func(p services.VoiceProgress) {
		wails.Event.Emit("voice.progress", p)
	}
	wails.RegisterService(application.NewService(app.NewVoice(voice)))
	shown := app.NewWindow(store)
	executable, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	updates, err := app.NewSelf(wails.Updater, app.SelfOptions{
		Version: version, PublicKey: updatesKey, Manifest: app.ReleaseManifest, Executable: executable,
		Open: wails.Browser.OpenURL, Unsaved: shown.HoldsClose,
	})
	if err != nil {
		log.Printf("updates are off: %v", err)
	}
	wails.RegisterService(application.NewService(updates))
	// The agents are asked for their lists only once the window has painted.
	sessions.OnCatalog = app.Events{}.Catalog
	sessions.OnPrep = app.Events{}.Prep
	sessions.OnWorktreeChange = app.Events{}.WorktreeChanged
	notifier := app.NewNotifier(store)
	sessions.OnNotice = notifier.Notify
	wails.RegisterService(application.NewService(notifier))
	shown.OnReady = sessions.Warm
	shown.OnQuit = wails.Quit
	wails.RegisterService(application.NewService(shown))

	window = wails.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            self.Name,
		Width:            1366,
		Height:           850,
		MinWidth:         1260,
		MinHeight:        784,
		BackgroundColour: application.NewRGB(26, 33, 48),
		URL:              "/",
		EnableFileDrop:   true,
		Permissions: map[application.PermissionType]application.Permission{
			application.PermissionMicrophone: application.PermissionAllow,
		},
	})
	notifier.Window = window
	window.OnWindowEvent(events.Common.WindowFilesDropped, app.DropHandler(conversations))
	// With files not saved, the UI asks before the window goes.
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		if shown.HoldsClose() {
			event.Cancel()
			wails.Event.Emit("window.unsaved")
		}
	})
	if os.Getenv("LUNA_MEASURE") != "" {
		log.Printf("measure: main_unix_ms=%d", time.Now().UnixMilli())
	}
	if err := wails.Run(); err != nil {
		log.Fatal(err)
	}
}
