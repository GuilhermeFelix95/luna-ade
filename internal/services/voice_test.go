package services

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type memVoiceStore struct {
	vals map[string]string
}

func (m *memVoiceStore) Setting(k string) (string, error) { return m.vals[k], nil }
func (m *memVoiceStore) SetSetting(k, v string) error {
	if m.vals == nil {
		m.vals = map[string]string{}
	}
	m.vals[k] = v
	return nil
}

func TestVoiceDownloadConfigureAndTranscribe(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/bin":
			_, _ = w.Write([]byte("#!/bin/sh\necho fake-bin\n"))
		case "/model-small":
			_, _ = w.Write([]byte("fake-ggml-model-bytes"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	dir := t.TempDir()
	store := &memVoiceStore{}
	v := NewVoice(store, dir)
	v.httpClient = srv.Client()
	v.binaryURL = srv.URL + "/bin"
	v.catalog = []VoiceModelSpec{
		{ID: "small", Name: "Small", FileName: "ggml-small-q5_1.bin", URL: srv.URL + "/model-small", SizeMB: 181, Recommended: true},
	}

	// Initially not installed.
	if st := v.Status(); st.Ready || st.BinaryInstalled {
		t.Fatalf("expected voice not ready initially, got %+v", st)
	}

	var gotDone bool
	v.OnProgress = func(p VoiceProgress) {
		if p.Done {
			gotDone = true
		}
	}

	if err := v.Download(context.Background(), "small"); err != nil {
		t.Fatalf("Download failed: %v", err)
	}
	if !gotDone {
		t.Fatalf("expected Done progress event")
	}

	st := v.Status()
	if !st.Ready || !st.BinaryInstalled || !st.Models[0].Installed {
		t.Fatalf("expected voice ready after download, got %+v", st)
	}

	if err := v.SetLanguage("en"); err != nil {
		t.Fatalf("SetLanguage failed: %v", err)
	}
	if got := v.Status().Language; got != "en" {
		t.Fatalf("expected language en, got %q", got)
	}

	// Verify Transcribe passes model, wav file, language, and prompt hint, and cleans output.
	var capturedArgs []string
	v.runBinary = func(_ context.Context, _ string, args []string) ([]byte, error) {
		capturedArgs = append([]string(nil), args...)
		return []byte("\n  [BLANK_AUDIO]\n  Olá Luna ADE  \n  tudo certo \n"), nil
	}

	fakeWav := base64.StdEncoding.EncodeToString(make([]byte, 64))
	text, err := v.Transcribe(context.Background(), fakeWav, "Projeto: Luna ADE")
	if err != nil {
		t.Fatalf("Transcribe failed: %v", err)
	}
	if text != "Olá Luna ADE tudo certo" {
		t.Fatalf("unexpected transcript: %q", text)
	}
	joined := strings.Join(capturedArgs, " ")
	if !strings.Contains(joined, "-l en") || !strings.Contains(joined, "--prompt Projeto: Luna ADE") {
		t.Fatalf("expected language and prompt flags, got: %s", joined)
	}

	// Uninstall removes all files and resets readiness.
	if err := v.Uninstall(); err != nil {
		t.Fatalf("Uninstall failed: %v", err)
	}
	if st := v.Status(); st.Ready || st.BinaryInstalled {
		t.Fatalf("expected voice not ready after uninstall, got %+v", st)
	}
	if _, err := os.Stat(filepath.Join(dir, "whisperfile")); !os.IsNotExist(err) {
		t.Fatalf("expected binary removed after uninstall")
	}
}
