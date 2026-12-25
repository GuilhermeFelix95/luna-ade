package app

import (
	"crypto"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha512"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/updater"
)

type silentHost struct{}

func (silentHost) Emit(string, ...any) bool                              { return true }
func (silentHost) OnEvent(string, func(any)) func()                      { return func() {} }
func (silentHost) OpenWindow(updater.WindowOptions) updater.WindowHandle { return nil }
func (silentHost) Quit()                                                 {}

func TestLunaUpdatesOnlyFromASignedRelease(t *testing.T) {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(public)
	if err != nil {
		t.Fatal(err)
	}
	key := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})

	program := []byte("#!/bin/sh\necho 0.2.0\n")
	digest := sha512.Sum512(program)
	signature, err := private.Sign(nil, digest[:], &ed25519.Options{Hash: crypto.SHA512})
	if err != nil {
		t.Fatal(err)
	}
	served := program
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/luna" {
			_, _ = w.Write(served)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"schemaVersion": 1, "version": "0.2.0", "artifacts": []map[string]any{{
			"url": "luna", "filename": "luna-linux", "platform": runtime.GOOS, "arch": runtime.GOARCH, "size": len(program),
			"digestAlgo": "sha512", "digest": base64.StdEncoding.EncodeToString(digest[:]),
			"signatureAlgo": "ed25519ph", "signature": base64.StdEncoding.EncodeToString(signature),
		}}})
	}))
	defer server.Close()

	opened, unsaved := "", false
	newSelf := func(version, executable string) *Self {
		self, err := NewSelf(updater.New(silentHost{}), SelfOptions{
			Version: version, PublicKey: key, Manifest: server.URL + "/update.json", Executable: executable,
			Open:    func(url string) error { opened = url; return nil },
			Unsaved: func() bool { return unsaved },
		})
		if err != nil {
			t.Fatal(err)
		}
		return self
	}
	mine := filepath.Join(t.TempDir(), "luna")

	local := newSelf("", mine)
	if latest, err := local.Check(); latest != "" || err != nil || local.Download() == nil {
		t.Fatalf("a copy built from the code must stay off: %q %v", latest, err)
	}

	packaged := newSelf("0.1.0", "/proc/luna") // a folder nobody can write to
	if latest, err := packaged.Check(); latest != "0.2.0" || err != nil || !packaged.Build().Manual || packaged.Download() == nil {
		t.Fatalf("a packaged copy only tells: %q %v %+v", latest, err, packaged.Build())
	}
	if _ = packaged.OpenPage(); opened != releases+"/tag/v0.2.0" {
		t.Fatalf("opened %q", opened)
	}

	served = []byte("#!/bin/sh\necho owned\n")
	tampered := newSelf("0.1.0", mine)
	if latest, _ := tampered.Check(); latest != "0.2.0" {
		t.Fatalf("latest %q", latest)
	}
	if err := tampered.Download(); err == nil || tampered.updater.DownloadedPath() != "" {
		t.Fatalf("a file the key did not sign was accepted: %v", err)
	}

	served = program
	self := newSelf("0.1.0", mine)
	if _, err := self.Check(); err != nil {
		t.Fatal(err)
	}
	if err := self.Download(); err != nil {
		t.Fatal(err)
	}
	staged, err := os.ReadFile(self.updater.DownloadedPath())
	if err != nil || string(staged) != string(program) {
		t.Fatalf("staged %q %v", staged, err)
	}
	unsaved = true
	if self.Restart() == nil {
		t.Fatal("restarted over unsaved files")
	}

	if latest, err := newSelf("0.2.0", mine).Check(); latest != "" || err != nil {
		t.Fatalf("already up to date: %q %v", latest, err)
	}
}
