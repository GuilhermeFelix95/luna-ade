package app

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/updater"
	"github.com/wailsapp/wails/v3/pkg/updater/providers/endpoint"
)

const (
	releases   = "https://github.com/GuilhermeFelix95/luna-ade/releases"
	releaseAPI = "https://api.github.com/repos/GuilhermeFelix95/luna-ade/releases/tags/v"
	// ReleaseManifest describes the newest release. Every file it names is signed.
	ReleaseManifest = releases + "/latest/download/update.json"
	checkTimeout    = 20 * time.Second
)

// SelfOptions is what Luna needs to know about its own copy.
type SelfOptions struct {
	Version    string // empty in a copy built from the code
	PublicKey  []byte // the only key a release may be signed with
	Manifest   string
	Executable string
	Open       func(url string) error
	Unsaved    func() bool // files edited and not saved
}

// SelfBuild says what this copy can do about a new version.
type SelfBuild struct {
	Version string `json:"version"` // empty: built from the code, never updates
	Manual  bool   `json:"manual"`  // installed where Luna cannot write, as by the .deb
}

// Self is bound to the frontend: Luna's own updates. No method takes an address.
type Self struct {
	updater *updater.Updater
	build   SelfBuild
	open    func(string) error
	unsaved func() bool

	mu          sync.Mutex
	latest      string
	notes       map[string]string
	cancel      context.CancelFunc
	downloading bool
}

// NewSelf configures the updater. Without a version or a key it stays off.
func NewSelf(u *updater.Updater, o SelfOptions) (*Self, error) {
	s := &Self{updater: u, open: o.Open, unsaved: o.Unsaved, notes: map[string]string{}}
	if o.Version == "" || len(strings.TrimSpace(string(o.PublicKey))) == 0 {
		return s, nil
	}
	// No total timeout on the client: it would cut a slow download.
	provider, err := endpoint.New(endpoint.Config{URL: o.Manifest, HTTPClient: &http.Client{}})
	if err != nil {
		return s, err
	}
	err = u.Init(updater.Config{
		CurrentVersion: o.Version,
		PublicKey:      o.PublicKey,
		Providers:      []updater.Provider{provider},
	})
	if err != nil {
		return s, err
	}
	s.build = SelfBuild{Version: o.Version, Manual: !writable(replaced(o.Executable))}
	return s, nil
}

// replaced is the folder of what an update swaps: the program, or on macOS the
// whole Luna.app it is in.
func replaced(executable string) string {
	dir := filepath.Dir(executable)
	contents := filepath.Dir(dir)
	bundle := filepath.Dir(contents)
	if filepath.Base(dir) == "MacOS" && filepath.Base(contents) == "Contents" && filepath.Ext(bundle) == ".app" {
		return filepath.Dir(bundle)
	}
	return dir
}

// writable says whether the new program can be put beside the current one.
func writable(dir string) bool {
	probe, err := os.CreateTemp(dir, ".luna-*")
	if err != nil {
		return false
	}
	_ = probe.Close()
	_ = os.Remove(probe.Name())
	return true
}

// Build says what this copy is.
func (s *Self) Build() SelfBuild { return s.build }

// Check returns the newer version published, or "" when there is none.
func (s *Self) Check() (string, error) {
	if s.build.Version == "" {
		return "", nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), checkTimeout)
	defer cancel()
	release, err := s.updater.Check(ctx)
	if err != nil {
		return "", errors.New("não foi possível consultar o GitHub")
	}
	latest := ""
	if release != nil {
		latest = release.Version
	}
	s.mu.Lock()
	s.latest = latest
	s.mu.Unlock()
	return latest, nil
}

// Download fetches and verifies the version Check found. Progress comes in the
// event "wails:updater:download-progress".
func (s *Self) Download() error {
	if s.build.Version == "" || s.build.Manual {
		return errors.New("esta instalação não se atualiza sozinha")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.mu.Lock()
	if s.downloading {
		s.mu.Unlock()
		return errors.New("já existe um download em andamento")
	}
	s.downloading = true
	s.cancel = cancel
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.downloading = false
		s.cancel = nil
		s.mu.Unlock()
	}()
	err := s.updater.DownloadAndInstall(ctx)
	switch {
	case err == nil:
		return nil
	case ctx.Err() != nil:
		return errors.New("download cancelado")
	case strings.Contains(err.Error(), "signature"), strings.Contains(err.Error(), "digest"):
		return errors.New("a assinatura do arquivo baixado não confere")
	default:
		return errors.New("o download falhou")
	}
}

// Cancel stops a download under way.
func (s *Self) Cancel() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cancel != nil {
		s.cancel()
	}
}

// Restart closes Luna and opens the downloaded version.
func (s *Self) Restart() error {
	if s.unsaved() {
		return errors.New("há arquivos não salvos: salve e tente de novo")
	}
	return s.updater.Restart(context.Background())
}

// Notes returns the markdown changelog for a release version, cached in memory.
func (s *Self) Notes(version string) (string, error) {
	version = strings.TrimPrefix(strings.TrimSpace(version), "v")
	if version == "" {
		return "", nil
	}
	for _, r := range version {
		if (r < '0' || r > '9') && r != '.' {
			return "", errors.New("versão inválida")
		}
	}
	s.mu.Lock()
	if cached, ok := s.notes[version]; ok {
		s.mu.Unlock()
		return cached, nil
	}
	s.mu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, releaseAPI+version, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	client := http.Client{Timeout: 10 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return "", nil
	}
	var payload struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil {
		return "", err
	}
	body := strings.TrimSpace(payload.Body)
	s.mu.Lock()
	s.notes[version] = body
	s.mu.Unlock()
	return body, nil
}

// OpenPage shows the release in the browser.
func (s *Self) OpenPage() error {
	s.mu.Lock()
	latest := s.latest
	s.mu.Unlock()
	if latest == "" {
		return s.open(releases + "/latest")
	}
	return s.open(releases + "/tag/v" + latest)
}
