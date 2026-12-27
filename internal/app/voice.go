package app

import (
	"context"

	"luna/internal/services"
)

// Voice exposes local offline speech-to-text (whisper.cpp) to the frontend.
type Voice struct{ service *services.Voice }

// NewVoice binds the voice dictation use cases.
func NewVoice(service *services.Voice) *Voice { return &Voice{service} }

// Status reports whether local voice dictation is installed and ready.
func (v *Voice) Status() services.VoiceStatus { return v.service.Status() }

// Download installs whisper.cpp (if needed) and the chosen model, then activates it.
func (v *Voice) Download(ctx context.Context, modelID string) error {
	return v.service.Download(ctx, modelID)
}

// CancelDownload aborts an active download.
func (v *Voice) CancelDownload() { v.service.CancelDownload() }

// SetModel selects an already-configured model as active.
func (v *Voice) SetModel(modelID string) error { return v.service.SetModel(modelID) }

// SetLanguage sets the transcription language ("pt", "en", "es", "auto").
func (v *Voice) SetLanguage(lang string) error { return v.service.SetLanguage(lang) }

// RemoveModel deletes a downloaded model file.
func (v *Voice) RemoveModel(modelID string) error { return v.service.RemoveModel(modelID) }

// Uninstall removes the local whisper.cpp binary and all downloaded models.
func (v *Voice) Uninstall() error { return v.service.Uninstall() }

// Transcribe converts a base64-encoded 16kHz mono WAV clip into text.
func (v *Voice) Transcribe(ctx context.Context, wavBase64, promptHint string) (string, error) {
	return v.service.Transcribe(ctx, wavBase64, promptHint)
}
