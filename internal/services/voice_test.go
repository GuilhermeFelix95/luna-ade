package services

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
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

func makeTestTarBz2(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var tarBuf bytes.Buffer
	tw := tar.NewWriter(&tarBuf)
	for name, data := range files {
		hdr := &tar.Header{
			Name: name,
			Mode: 0o755,
			Size: int64(len(data)),
		}
		if err := tw.WriteHeader(hdr); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("bzip2", "-c")
	cmd.Stdin = &tarBuf
	out, err := cmd.Output()
	if err != nil {
		t.Skipf("bzip2 CLI not available to build test archive: %v", err)
	}
	return out
}

func makeValidWav(samples int) []byte {
	buf := make([]byte, 44+samples*2)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], uint32(36+samples*2))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1)
	binary.LittleEndian.PutUint16(buf[22:24], 1)
	binary.LittleEndian.PutUint32(buf[24:28], 16000)
	binary.LittleEndian.PutUint32(buf[28:32], 32000)
	binary.LittleEndian.PutUint16(buf[32:34], 2)
	binary.LittleEndian.PutUint16(buf[34:36], 16)
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], uint32(samples*2))
	return buf
}

func TestVoiceDownloadConfigureAndTranscribe(t *testing.T) {
	runtimeArchive := makeTestTarBz2(t, map[string][]byte{
		"sherpa-root/bin/sherpa-onnx-offline-websocket-server": []byte("#!/bin/sh\n"),
		"sherpa-root/lib/libonnxruntime.so":                    []byte("fake-so"),
	})
	modelArchive := makeTestTarBz2(t, map[string][]byte{
		"model-root/encoder.int8.onnx":    []byte("enc"),
		"model-root/encoder.int8.weights": []byte("weights"),
		"model-root/decoder.int8.onnx":    []byte("dec"),
		"model-root/joiner.int8.onnx":     []byte("joi"),
		"model-root/tokens.txt":           []byte("a 1\n"),
	})

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/runtime.tar.bz2":
			_, _ = w.Write(runtimeArchive)
		case "/parakeet.tar.bz2":
			_, _ = w.Write(modelArchive)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	dir := t.TempDir()
	store := &memVoiceStore{}
	v := NewVoice(store, dir)
	v.httpClient = srv.Client()
	v.runtimeURL = srv.URL + "/runtime.tar.bz2"
	v.catalog = []VoiceModelSpec{
		{
			ID:          "parakeet-v3",
			Name:        "Parakeet v3",
			Kind:        "nemo_transducer",
			DirName:     "parakeet-v3",
			URL:         srv.URL + "/parakeet.tar.bz2",
			SizeMB:      465,
			Recommended: true,
		},
	}

	if st := v.Status(); st.Ready || st.BinaryInstalled {
		t.Fatalf("expected voice not ready initially, got %+v", st)
	}

	var gotDone bool
	v.OnProgress = func(p VoiceProgress) {
		if p.Done {
			gotDone = true
		}
	}

	if err := v.Download(context.Background(), "parakeet-v3"); err != nil {
		t.Fatalf("Download failed: %v", err)
	}
	if !gotDone {
		t.Fatalf("expected Done progress event")
	}

	st := v.Status()
	if !st.Ready || !st.BinaryInstalled || !st.Models[0].Installed {
		t.Fatalf("expected voice ready after download, got %+v", st)
	}

	var gotModel, gotLang string
	v.transcribe = func(_ context.Context, wav []byte, spec VoiceModelSpec, lang string) (string, error) {
		sr, floats, err := wavToFloat32Bytes(wav)
		if err != nil || sr != 16000 || len(floats) != 64*4 {
			t.Fatalf("unexpected wav conversion: sr=%d len=%d err=%v", sr, len(floats), err)
		}
		gotModel = spec.ID
		gotLang = lang
		return "  [BLANK_AUDIO]\n  Olá Luna ADE  \n", nil
	}

	fakeWav := base64.StdEncoding.EncodeToString(makeValidWav(64))
	text, err := v.Transcribe(context.Background(), fakeWav, "Projeto: Luna ADE")
	if err != nil {
		t.Fatalf("Transcribe failed: %v", err)
	}
	if text != "Olá Luna ADE" || gotModel != "parakeet-v3" || gotLang != "pt" {
		t.Fatalf("unexpected result: text=%q model=%q lang=%q", text, gotModel, gotLang)
	}

	// Simulate an outdated runtime (missing/old .version): Transcribe upgrades runtime automatically while keeping the model.
	if err := os.WriteFile(v.runtimeVersionPath(), []byte("v1.12.20\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if v.runtimeReady() {
		t.Fatalf("expected runtimeReady() false for outdated version")
	}
	if _, err := v.Transcribe(context.Background(), fakeWav, ""); err != nil {
		t.Fatalf("Transcribe after runtime auto-upgrade failed: %v", err)
	}
	if !v.runtimeReady() {
		t.Fatalf("expected runtimeReady() true after auto-upgrade")
	}
	if !v.modelInstalled(v.catalog[0]) {
		t.Fatalf("expected model preserved after runtime auto-upgrade")
	}

	if err := v.Uninstall(); err != nil {
		t.Fatalf("Uninstall failed: %v", err)
	}
	if st := v.Status(); st.Ready || st.BinaryInstalled {
		t.Fatalf("expected voice not ready after uninstall, got %+v", st)
	}
	if _, err := os.Stat(filepath.Join(dir, "sherpa-onnx")); !os.IsNotExist(err) {
		t.Fatalf("expected runtime removed after uninstall")
	}
}

func TestVoiceRealSmoke(t *testing.T) {
	if os.Getenv("LUNA_VOICE_SMOKE") != "1" {
		t.Skip("set LUNA_VOICE_SMOKE=1 to run against local ~/.local/share/luna-dev/voice")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	v := NewVoice(nil, filepath.Join(home, ".local/share/luna-dev/voice"))
	defer v.Close()

	b64 := base64.StdEncoding.EncodeToString(makeValidWav(32000)) // 2s of 16kHz audio
	t0 := time.Now()
	txt, err := v.Transcribe(context.Background(), b64, "")
	t.Logf("call1 (upgrade+boot+2s): elapsed=%v err=%v text=%q", time.Since(t0), err, txt)
	if err != nil {
		t.Fatal(err)
	}
	t1 := time.Now()
	txt2, err := v.Transcribe(context.Background(), b64, "")
	t.Logf("call2 (warm 2s): elapsed=%v err=%v text=%q", time.Since(t1), err, txt2)
	if err != nil {
		t.Fatal(err)
	}
}
