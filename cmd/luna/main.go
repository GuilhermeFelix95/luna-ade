// Command luna is the desktop app.
package main

import (
	"log"
	"os"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/frontend"
	"luna/internal/app"
)

func main() {
	wails := application.New(application.Options{
		Name: "Luna",
		Services: []application.Service{
			application.NewService(app.NewTerminal()),
			application.NewService(&app.Window{}),
		},
		Assets: application.AssetOptions{Handler: application.AssetFileServerFS(frontend.Assets)},
	})
	wails.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Luna",
		Width:            1100,
		Height:           700,
		MinWidth:         900,
		MinHeight:        560,
		BackgroundColour: application.NewRGB(26, 33, 48),
		URL:              "/",
	})
	if os.Getenv("LUNA_MEASURE") != "" {
		log.Printf("measure: main_unix_ms=%d", time.Now().UnixMilli())
	}
	if err := wails.Run(); err != nil {
		log.Fatal(err)
	}
}
