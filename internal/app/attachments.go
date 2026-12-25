package app

import (
	"bytes"
	"encoding/base64"
	"errors"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"luna/internal/clipboard"
	"luna/internal/core"
)

// Attachments is what was copied for a message, and what could not be.
type Attachments struct {
	Target string          `json:"target,omitempty"` // the box they were dropped on
	Files  []core.Attached `json:"files"`
	TooBig []string        `json:"tooBig,omitempty"` // names
}

// attachPaths copies files the system handed over: the interface never names a
// path.
func (s *Sessions) attachPaths(paths []string) (Attachments, error) {
	out := Attachments{Files: []core.Attached{}}
	for _, path := range paths {
		a, err := s.service.KeepFile(path)
		switch {
		case errors.Is(err, core.ErrTooBig):
			out.TooBig = append(out.TooBig, filepath.Base(path))
		case errors.Is(err, core.ErrNotFound): // a folder, or gone
		case err != nil:
			return out, err
		default:
			out.Files = append(out.Files, a)
		}
	}
	return out, nil
}

// PickAttachments asks for files with the system's dialog.
func (s *Sessions) PickAttachments() (Attachments, error) {
	paths, err := application.Get().Dialog.OpenFile().SetTitle("Anexar arquivo").
		PromptForMultipleSelection()
	if err != nil || len(paths) == 0 {
		return Attachments{Files: []core.Attached{}}, err
	}
	return s.attachPaths(paths)
}

// AttachPasted keeps what was pasted, which has no path.
func (s *Sessions) AttachPasted(name, data string) (core.Attached, error) {
	return s.service.Keep(name, base64.NewDecoder(base64.StdEncoding, strings.NewReader(data)))
}

// AttachClipboard keeps the image or the files copied to the clipboard, which
// the webview does not give to the page. It is called on a paste with no text.
func (s *Sessions) AttachClipboard() (Attachments, error) {
	content := clipboard.Read(application.InvokeSync)
	if content.PNG == nil {
		return s.attachPaths(content.Files)
	}
	a, err := s.service.Keep("print.png", bytes.NewReader(content.PNG))
	switch {
	case errors.Is(err, core.ErrTooBig):
		return Attachments{Files: []core.Attached{}, TooBig: []string{"print.png"}}, nil
	case err != nil:
		return Attachments{Files: []core.Attached{}}, err
	}
	return Attachments{Files: []core.Attached{a}}, nil
}

// Detach drops a file that will not be sent.
func (s *Sessions) Detach(fileID string) error { return s.service.Detach(fileID) }

// DropHandler copies the files dropped on a box and tells the interface. A
// function, not a method, so that the interface cannot call it.
func DropHandler(s *Sessions) func(*application.WindowEvent) {
	return func(event *application.WindowEvent) { s.dropped(event) }
}

func (s *Sessions) dropped(window *application.WindowEvent) {
	details := window.Context().DropTargetDetails()
	if details == nil {
		return
	}
	paths := window.Context().DroppedFiles()
	go func() {
		out, err := s.attachPaths(paths)
		if err != nil {
			return
		}
		out.Target = details.ElementID
		application.Get().Event.Emit("attachments.dropped", out)
	}()
}
