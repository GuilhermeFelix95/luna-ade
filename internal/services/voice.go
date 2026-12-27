package services

import (
	"archive/tar"
	"bytes"
	"compress/bzip2"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"luna/internal/proctree"
)

const (
	voiceModelSetting    = "voice_model"
	voiceLanguageSetting = "voice_language"

	defaultVoiceModel    = "parakeet-v3"
	defaultVoiceLanguage = "pt"

	sherpaVersion    = "v2.0.4"
	sherpaReleaseURL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/" + sherpaVersion

	maxVoiceAudioBytes = 25 << 20 // 25 MiB WAV
	voiceIdleTimeout   = 3 * time.Minute
	wsFrameMaxBytes    = 32 * 1024
)

// VoiceModelSpec describes one downloadable sherpa-onnx ASR model.
type VoiceModelSpec struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Detail      string `json:"detail"`
	Kind        string `json:"-"` // "nemo_transducer" or "whisper"
	DirName     string `json:"-"`
	Prefix      string `json:"-"` // file prefix inside DirName (e.g. "base-" or "turbo-" or "")
	URL         string `json:"-"`
	SizeMB      int    `json:"sizeMB"`
	Recommended bool   `json:"recommended"`
	Installed   bool   `json:"installed"`
}

// VoiceStatus describes the current installation and configuration of local voice dictation.
type VoiceStatus struct {
	Ready           bool             `json:"ready"`
	BinaryInstalled bool             `json:"binaryInstalled"`
	Model           string           `json:"model"`
	Language        string           `json:"language"`
	Models          []VoiceModelSpec `json:"models"`
	Downloading     bool             `json:"downloading"`
	Stage           string           `json:"stage"`
	Progress        int              `json:"progress"`
	Error           string           `json:"error"`
}

// VoiceProgress is emitted while downloading the runtime or model.
type VoiceProgress struct {
	Downloading bool   `json:"downloading"`
	Stage       string `json:"stage"`
	Progress    int    `json:"progress"`
	Model       string `json:"model"`
	Done        bool   `json:"done"`
	Error       string `json:"error"`
}

var voiceCatalog = []VoiceModelSpec{
	{
		ID:          "parakeet-v3",
		Name:        "Parakeet TDT 0.6B v3 (int8)",
		Detail:      "Ultra-rápido em tempo real na CPU com pontuação automática (PT-BR + 24 idiomas)",
		Kind:        "nemo_transducer",
		DirName:     "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
		URL:         "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
		SizeMB:      465,
		Recommended: true,
	},
	{
		ID:      "whisper-base",
		Name:    "Whisper Base ONNX (int8)",
		Detail:  "Mais leve em disco (~197 MB), rápido em CPU com AVX2",
		Kind:    "whisper",
		DirName: "sherpa-onnx-whisper-base",
		Prefix:  "base-",
		URL:     "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-base.tar.bz2",
		SizeMB:  197,
	},
	{
		ID:      "whisper-turbo",
		Name:    "Whisper Large v3 Turbo ONNX (int8)",
		Detail:  "Alta precisão em português e termos técnicos de código",
		Kind:    "whisper",
		DirName: "sherpa-onnx-whisper-turbo",
		Prefix:  "turbo-",
		URL:     "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-turbo.tar.bz2",
		SizeMB:  537,
	},
}

var allowedVoiceLanguages = map[string]bool{
	"pt":   true,
	"en":   true,
	"es":   true,
	"auto": true,
}

type voiceStore interface {
	Setting(key string) (string, error)
	SetSetting(key, value string) error
}

// Voice manages on-demand local speech-to-text using sherpa-onnx with AVX2/SIMD acceleration.
type Voice struct {
	store voiceStore
	dir   string

	// OnProgress notifies the UI of download progress. Optional.
	OnProgress func(VoiceProgress)

	// Hooks for tests.
	httpClient *http.Client
	runtimeURL string
	catalog    []VoiceModelSpec
	transcribe func(ctx context.Context, wav []byte, spec VoiceModelSpec, lang string) (string, error)

	mu          sync.Mutex
	downloading bool
	stage       string
	progress    int
	lastErr     string
	cancelDL    context.CancelFunc

	// Hot on-demand websocket server state, guarded by srvMu.
	srvMu     sync.Mutex
	srvCmd    *exec.Cmd
	srvCancel context.CancelFunc
	srvPort   int
	srvKey    string // "<modelID>:<lang>"
	idleTimer *time.Timer
}

// NewVoice creates the local voice dictation service rooted at dir.
func NewVoice(store voiceStore, dir string) *Voice {
	v := &Voice{
		store:      store,
		dir:        dir,
		httpClient: &http.Client{Timeout: 0},
		runtimeURL: defaultSherpaRuntimeURL(),
		catalog:    voiceCatalog,
	}
	v.transcribe = v.transcribeViaServer
	return v
}

func defaultSherpaRuntimeURL() string {
	switch runtime.GOOS {
	case "darwin":
		return sherpaReleaseURL + "/sherpa-onnx-" + sherpaVersion + "-osx-universal2-shared-no-tts.tar.bz2"
	case "windows":
		return sherpaReleaseURL + "/sherpa-onnx-" + sherpaVersion + "-win-x64-shared-MD-Release-no-tts.tar.bz2"
	default:
		if runtime.GOARCH == "arm64" {
			return sherpaReleaseURL + "/sherpa-onnx-" + sherpaVersion + "-linux-aarch64-shared-no-tts.tar.bz2"
		}
		return sherpaReleaseURL + "/sherpa-onnx-" + sherpaVersion + "-linux-x64-shared-no-tts.tar.bz2"
	}
}

func (v *Voice) runtimeDir() string { return filepath.Join(v.dir, "sherpa-onnx") }

func (v *Voice) runtimeVersionPath() string { return filepath.Join(v.runtimeDir(), ".version") }

func (v *Voice) runtimeReady() bool {
	if !fileReady(v.serverBinaryPath()) {
		return false
	}
	b, err := os.ReadFile(v.runtimeVersionPath())
	return err == nil && strings.TrimSpace(string(b)) == sherpaVersion
}

func (v *Voice) serverBinaryPath() string {
	name := "sherpa-onnx-offline-websocket-server"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(v.runtimeDir(), "bin", name)
}

func (v *Voice) modelDir(spec VoiceModelSpec) string {
	return filepath.Join(v.dir, "models", spec.DirName)
}

func (v *Voice) modelSpec(id string) (VoiceModelSpec, bool) {
	for _, m := range v.catalog {
		if m.ID == id {
			return m, true
		}
	}
	return VoiceModelSpec{}, false
}

func fileReady(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir() && info.Size() > 0
}

func (v *Voice) modelInstalled(spec VoiceModelSpec) bool {
	dir := v.modelDir(spec)
	if spec.Kind == "nemo_transducer" {
		enc := filepath.Join(dir, "encoder.int8.onnx")
		encInfo, err := os.Stat(enc)
		if err != nil || encInfo.IsDir() || encInfo.Size() == 0 {
			return false
		}
		// Parakeet int8 may store external weights alongside encoder.int8.onnx.
		if encInfo.Size() < 100<<20 && !fileReady(filepath.Join(dir, "encoder.int8.weights")) {
			return false
		}
		return fileReady(filepath.Join(dir, "decoder.int8.onnx")) &&
			fileReady(filepath.Join(dir, "joiner.int8.onnx")) &&
			fileReady(filepath.Join(dir, "tokens.txt"))
	}
	return fileReady(filepath.Join(dir, spec.Prefix+"encoder.int8.onnx")) &&
		fileReady(filepath.Join(dir, spec.Prefix+"decoder.int8.onnx")) &&
		fileReady(filepath.Join(dir, spec.Prefix+"tokens.txt"))
}

func (v *Voice) selectedModel() string {
	if v.store != nil {
		if val, err := v.store.Setting(voiceModelSetting); err == nil {
			if _, ok := v.modelSpec(val); ok {
				return val
			}
		}
	}
	return defaultVoiceModel
}

func (v *Voice) selectedLanguage() string {
	if v.store != nil {
		if val, err := v.store.Setting(voiceLanguageSetting); err == nil && allowedVoiceLanguages[val] {
			return val
		}
	}
	return defaultVoiceLanguage
}

// Status returns whether local voice dictation is installed and ready to use.
func (v *Voice) Status() VoiceStatus {
	binOK := fileReady(v.serverBinaryPath())
	selected := v.selectedModel()
	lang := v.selectedLanguage()

	models := make([]VoiceModelSpec, len(v.catalog))
	selectedInstalled := false
	for i, m := range v.catalog {
		m.Installed = v.modelInstalled(m)
		if m.ID == selected && m.Installed {
			selectedInstalled = true
		}
		models[i] = m
	}

	v.mu.Lock()
	downloading := v.downloading
	stage := v.stage
	progress := v.progress
	lastErr := v.lastErr
	v.mu.Unlock()

	return VoiceStatus{
		Ready:           binOK && selectedInstalled && !downloading,
		BinaryInstalled: binOK,
		Model:           selected,
		Language:        lang,
		Models:          models,
		Downloading:     downloading,
		Stage:           stage,
		Progress:        progress,
		Error:           lastErr,
	}
}

// SetModel selects the active ASR model and resets the hot server if running.
func (v *Voice) SetModel(modelID string) error {
	if _, ok := v.modelSpec(modelID); !ok {
		return fmt.Errorf("modelo de voz inválido: %s", modelID)
	}
	v.StopServer()
	if v.store == nil {
		return nil
	}
	return v.store.SetSetting(voiceModelSetting, modelID)
}

// SetLanguage selects the transcription language ("pt", "en", "es", or "auto").
func (v *Voice) SetLanguage(lang string) error {
	if !allowedVoiceLanguages[lang] {
		return fmt.Errorf("idioma inválido: %s", lang)
	}
	v.StopServer()
	if v.store == nil {
		return nil
	}
	return v.store.SetSetting(voiceLanguageSetting, lang)
}

// CancelDownload aborts an active runtime/model download if any.
func (v *Voice) CancelDownload() {
	v.mu.Lock()
	cancel := v.cancelDL
	v.mu.Unlock()
	if cancel != nil {
		cancel()
	}
}

// Close shuts down any running local ASR server.
func (v *Voice) Close() {
	v.CancelDownload()
	v.StopServer()
}

// StopServer terminates the warm background sherpa-onnx websocket server if running.
func (v *Voice) StopServer() {
	v.srvMu.Lock()
	defer v.srvMu.Unlock()
	v.stopServerLocked()
}

func (v *Voice) stopServerLocked() {
	if v.idleTimer != nil {
		v.idleTimer.Stop()
		v.idleTimer = nil
	}
	if v.srvCancel != nil {
		v.srvCancel()
		v.srvCancel = nil
	}
	if v.srvCmd != nil && v.srvCmd.Process != nil {
		_ = v.srvCmd.Process.Kill()
		_ = v.srvCmd.Wait()
	}
	v.srvCmd = nil
	v.srvPort = 0
	v.srvKey = ""
}

func (v *Voice) emit(p VoiceProgress) {
	v.mu.Lock()
	v.downloading = p.Downloading
	v.stage = p.Stage
	v.progress = p.Progress
	if p.Error != "" {
		v.lastErr = p.Error
	} else if p.Downloading || p.Done {
		v.lastErr = ""
	}
	v.mu.Unlock()
	if v.OnProgress != nil {
		v.OnProgress(p)
	}
}

// Download installs sherpa-onnx (if missing) and the chosen ONNX model, then activates it.
func (v *Voice) Download(ctx context.Context, modelID string) error {
	if modelID == "" {
		modelID = v.selectedModel()
	}
	spec, ok := v.modelSpec(modelID)
	if !ok {
		return fmt.Errorf("modelo de voz inválido: %s", modelID)
	}

	dlCtx, cancel := context.WithCancel(ctx)
	v.mu.Lock()
	if v.downloading {
		v.mu.Unlock()
		cancel()
		return errors.New("já existe um download de voz em andamento")
	}
	v.downloading = true
	v.stage = "Preparando download…"
	v.progress = 0
	v.lastErr = ""
	v.cancelDL = cancel
	v.mu.Unlock()

	defer func() {
		cancel()
		v.mu.Lock()
		v.downloading = false
		v.cancelDL = nil
		v.mu.Unlock()
	}()

	if err := os.MkdirAll(filepath.Join(v.dir, "models"), 0o755); err != nil {
		v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: err.Error()})
		return err
	}

	needBin := !v.runtimeReady()
	needModel := !v.modelInstalled(spec)

	if needBin {
		if err := v.installRuntime(dlCtx, modelID, needModel); err != nil {
			msg := downloadErrMessage(err)
			v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: msg})
			return err
		}
	}

	if needModel {
		stage := fmt.Sprintf("Baixando %s (~%d MB)…", spec.Name, spec.SizeMB)
		basePct := 0
		if needBin {
			basePct = 18
		}
		v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: basePct, Model: modelID})
		tmpArchive := filepath.Join(v.dir, "models", spec.ID+".tar.bz2.tmp")
		err := v.downloadFile(dlCtx, spec.URL, tmpArchive, 0o644, func(pct int) {
			total := basePct + (pct*(94-basePct))/100
			v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: total, Model: modelID})
		})
		if err != nil {
			_ = os.Remove(tmpArchive)
			msg := downloadErrMessage(err)
			v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: msg})
			return err
		}
		v.emit(VoiceProgress{Downloading: true, Stage: "Extraindo modelo…", Progress: 96, Model: modelID})
		err = extractTarBz2(tmpArchive, v.modelDir(spec), true, func(rel string) bool {
			// Skip sample audio and full-precision fp32 ONNX duplicates; keep int8 graphs, external .weights/.data, and tokens.
			if strings.HasPrefix(rel, "test_wavs/") {
				return false
			}
			if strings.HasSuffix(rel, ".onnx") && !strings.HasSuffix(rel, ".int8.onnx") {
				return false
			}
			return true
		})
		_ = os.Remove(tmpArchive)
		if err != nil {
			msg := downloadErrMessage(err)
			v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: msg})
			return err
		}
	}

	if err := v.SetModel(modelID); err != nil {
		v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: err.Error()})
		return err
	}

	v.emit(VoiceProgress{Downloading: false, Stage: "Pronto", Progress: 100, Model: modelID, Done: true})
	return nil
}

func (v *Voice) installRuntime(ctx context.Context, modelID string, alsoModel bool) error {
	v.StopServer()
	if err := os.MkdirAll(v.dir, 0o755); err != nil {
		return err
	}
	stage := "Baixando motor sherpa-onnx " + sherpaVersion + " (AVX2)…"
	v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: 0, Model: modelID})
	tmpArchive := filepath.Join(v.dir, "sherpa-runtime.tar.bz2.tmp")
	err := v.downloadFile(ctx, v.runtimeURL, tmpArchive, 0o644, func(pct int) {
		total := pct
		if alsoModel {
			total = (pct * 15) / 100
		}
		v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: total, Model: modelID})
	})
	if err != nil {
		_ = os.Remove(tmpArchive)
		return err
	}
	v.emit(VoiceProgress{Downloading: true, Stage: "Extraindo motor sherpa-onnx…", Progress: 16, Model: modelID})
	err = extractTarBz2(tmpArchive, v.runtimeDir(), true, func(rel string) bool {
		return strings.HasPrefix(rel, "lib/") ||
			rel == "bin/sherpa-onnx-offline-websocket-server" ||
			rel == "bin/sherpa-onnx-offline-websocket-server.exe" ||
			strings.HasSuffix(rel, ".dll")
	})
	_ = os.Remove(tmpArchive)
	if err != nil {
		return err
	}
	return os.WriteFile(v.runtimeVersionPath(), []byte(sherpaVersion+"\n"), 0o644)
}

func downloadErrMessage(err error) string {
	if errors.Is(err, context.Canceled) {
		return "Download cancelado."
	}
	return err.Error()
}

func (v *Voice) downloadFile(ctx context.Context, url, dest string, perm os.FileMode, onPct func(int)) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Luna-ADE")

	resp, err := v.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("erro ao baixar (%s): HTTP %d", filepath.Base(dest), resp.StatusCode)
	}

	f, err := os.OpenFile(dest, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}

	cleanup := func() {
		_ = f.Close()
		_ = os.Remove(dest)
	}

	total := resp.ContentLength
	var written int64
	buf := make([]byte, 64*1024)
	lastEmit := time.Time{}
	lastPct := -1

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				cleanup()
				return werr
			}
			written += int64(n)
			if total > 0 && onPct != nil {
				pct := int((written * 100) / total)
				if pct > 100 {
					pct = 100
				}
				now := time.Now()
				if pct != lastPct && (pct == 100 || now.Sub(lastEmit) >= 150*time.Millisecond) {
					lastPct = pct
					lastEmit = now
					onPct(pct)
				}
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			cleanup()
			return readErr
		}
	}

	if err := f.Close(); err != nil {
		_ = os.Remove(dest)
		return err
	}
	return nil
}

// extractTarBz2 extracts matching files from a .tar.bz2 archive into destDir.
// When stripTop is true, the archive's leading directory component is stripped.
func extractTarBz2(archivePath, destDir string, stripTop bool, keep func(rel string) bool) error {
	f, err := os.Open(archivePath)
	if err != nil {
		return err
	}
	defer f.Close()

	stageDir := destDir + ".extract"
	_ = os.RemoveAll(stageDir)
	if err := os.MkdirAll(stageDir, 0o755); err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(stageDir) }()

	stageRoot := filepath.Clean(stageDir)
	stagePrefix := stageRoot + string(os.PathSeparator)
	type pendingLink struct{ src, dst string }
	var links []pendingLink

	tr := tar.NewReader(bzip2.NewReader(f))
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		name := filepath.ToSlash(filepath.Clean(hdr.Name))
		name = strings.TrimPrefix(name, "./")
		if stripTop {
			if idx := strings.IndexByte(name, '/'); idx >= 0 {
				name = name[idx+1:]
			} else {
				continue
			}
		}
		if name == "" || name == "." || strings.Contains(name, "..") || filepath.IsAbs(name) {
			continue
		}
		if keep != nil && !keep(name) {
			continue
		}

		target := filepath.Clean(filepath.Join(stageRoot, filepath.FromSlash(name)))
		if !strings.HasPrefix(target, stagePrefix) {
			continue
		}
		switch hdr.Typeflag {
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			mode := os.FileMode(hdr.Mode) & 0o755
			if mode == 0 {
				mode = 0o644
			}
			out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
			if err != nil {
				return err
			}
			if _, err := io.Copy(out, tr); err != nil {
				_ = out.Close()
				return err
			}
			if err := out.Close(); err != nil {
				return err
			}
		case tar.TypeSymlink:
			// Materialize same-directory sibling library links (e.g. libonnxruntime.so -> libonnxruntime.so.1.x)
			// as regular file links/copies so extraction stays safe and works on Windows without symlink privileges.
			linkBase := filepath.Base(hdr.Linkname)
			if linkBase != hdr.Linkname || linkBase == "." || linkBase == ".." || filepath.IsAbs(hdr.Linkname) {
				continue
			}
			resolved := filepath.Clean(filepath.Join(filepath.Dir(target), linkBase))
			if !strings.HasPrefix(resolved, stagePrefix) {
				continue
			}
			links = append(links, pendingLink{src: resolved, dst: target})
		}
	}

	for _, l := range links {
		if !fileReady(l.src) {
			continue
		}
		if err := os.MkdirAll(filepath.Dir(l.dst), 0o755); err != nil {
			return err
		}
		_ = os.Remove(l.dst)
		if err := os.Link(l.src, l.dst); err != nil {
			if data, rerr := os.ReadFile(l.src); rerr == nil {
				_ = os.WriteFile(l.dst, data, 0o755)
			}
		}
	}

	_ = os.RemoveAll(destDir)
	if err := os.MkdirAll(filepath.Dir(destDir), 0o755); err != nil {
		return err
	}
	return os.Rename(stageDir, destDir)
}

// RemoveModel deletes a downloaded model directory from disk.
func (v *Voice) RemoveModel(modelID string) error {
	spec, ok := v.modelSpec(modelID)
	if !ok {
		return fmt.Errorf("modelo de voz inválido: %s", modelID)
	}
	v.StopServer()
	if err := os.RemoveAll(v.modelDir(spec)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Uninstall removes the local sherpa-onnx runtime and all downloaded models.
func (v *Voice) Uninstall() error {
	v.Close()
	if err := os.RemoveAll(v.dir); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Transcribe converts a base64-encoded 16kHz mono WAV clip into text using local sherpa-onnx.
func (v *Voice) Transcribe(ctx context.Context, wavBase64, _ string) (string, error) {
	spec, ok := v.modelSpec(v.selectedModel())
	if !ok {
		return "", errors.New("modelo de voz inválido")
	}
	if !v.modelInstalled(spec) {
		return "", errors.New("modelo de voz não instalado: baixe em Configurações › Voz")
	}
	if !fileReady(v.serverBinaryPath()) {
		return "", errors.New("ditado por voz não instalado: baixe em Configurações › Voz")
	}
	if !v.runtimeReady() {
		if err := v.installRuntime(ctx, spec.ID, false); err != nil {
			return "", fmt.Errorf("erro ao atualizar motor de voz: %w", err)
		}
	}

	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(wavBase64))
	if err != nil {
		return "", fmt.Errorf("áudio inválido: %w", err)
	}
	if len(raw) < 44 {
		return "", errors.New("gravação muito curta")
	}
	if len(raw) > maxVoiceAudioBytes {
		return "", errors.New("gravação excede o limite máximo de 25 MB")
	}

	text, err := v.transcribe(ctx, raw, spec, v.selectedLanguage())
	if err != nil {
		return "", err
	}
	return cleanTranscript(text), nil
}

func (v *Voice) ensureServerLocked(ctx context.Context, spec VoiceModelSpec, lang string) (int, error) {
	key := spec.ID + ":" + lang
	if v.srvCmd != nil && v.srvCmd.Process != nil && v.srvKey == key && v.srvPort > 0 {
		if dialable(v.srvPort) {
			v.resetIdleLocked()
			return v.srvPort, nil
		}
		v.stopServerLocked()
	} else if v.srvCmd != nil {
		v.stopServerLocked()
	}

	port, err := freeLocalPort()
	if err != nil {
		return 0, err
	}

	threads := runtime.NumCPU()
	if threads > 8 {
		threads = 8
	}
	if threads < 2 {
		threads = 2
	}

	dir := v.modelDir(spec)
	args := []string{
		"--port=" + strconv.Itoa(port),
		"--num-threads=" + strconv.Itoa(threads),
		"--num-work-threads=1",
		"--num-io-threads=1",
	}
	if spec.Kind == "nemo_transducer" {
		args = append(args,
			"--model-type=nemo_transducer",
			"--encoder="+filepath.Join(dir, "encoder.int8.onnx"),
			"--decoder="+filepath.Join(dir, "decoder.int8.onnx"),
			"--joiner="+filepath.Join(dir, "joiner.int8.onnx"),
			"--tokens="+filepath.Join(dir, "tokens.txt"),
		)
	} else {
		args = append(args,
			"--model-type=whisper",
			"--whisper-encoder="+filepath.Join(dir, spec.Prefix+"encoder.int8.onnx"),
			"--whisper-decoder="+filepath.Join(dir, spec.Prefix+"decoder.int8.onnx"),
			"--tokens="+filepath.Join(dir, spec.Prefix+"tokens.txt"),
			"--whisper-tail-paddings=300",
		)
		if lang != "" && lang != "auto" {
			args = append(args, "--whisper-language="+lang)
		}
	}

	srvCtx, srvCancel := context.WithCancel(context.Background())
	cmd := exec.CommandContext(srvCtx, v.serverBinaryPath(), args...)
	cmd.Dir = v.dir
	cmd.Env = sherpaEnv(v.runtimeDir())
	proctree.Contain(cmd)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		srvCancel()
		return 0, fmt.Errorf("erro ao iniciar servidor de voz: %w", err)
	}

	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		if ctx.Err() != nil {
			srvCancel()
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
			return 0, ctx.Err()
		}
		if dialable(port) {
			v.srvCmd = cmd
			v.srvCancel = srvCancel
			v.srvPort = port
			v.srvKey = key
			v.resetIdleLocked()
			return port, nil
		}
		time.Sleep(100 * time.Millisecond)
	}

	srvCancel()
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
	detail := strings.TrimSpace(stderr.String())
	if detail != "" {
		return 0, fmt.Errorf("servidor de voz não respondeu: %s", detail)
	}
	return 0, errors.New("servidor de voz não respondeu a tempo")
}

func (v *Voice) resetIdleLocked() {
	if v.idleTimer != nil {
		v.idleTimer.Stop()
	}
	v.idleTimer = time.AfterFunc(voiceIdleTimeout, v.StopServer)
}

func (v *Voice) transcribeViaServer(ctx context.Context, wav []byte, spec VoiceModelSpec, lang string) (string, error) {
	v.srvMu.Lock()
	defer v.srvMu.Unlock()

	port, err := v.ensureServerLocked(ctx, spec, lang)
	if err != nil {
		return "", err
	}
	v.resetIdleLocked()

	sampleRate, pcmFloats, err := wavToFloat32Bytes(wav)
	if err != nil {
		return "", err
	}

	callCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()

	conn, _, err := websocket.Dial(callCtx, fmt.Sprintf("ws://127.0.0.1:%d", port), nil)
	if err != nil {
		v.stopServerLocked()
		return "", fmt.Errorf("erro ao conectar ao servidor de voz: %w", err)
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "") }()

	// sherpa-onnx-offline-websocket-server protocol:
	// [int32LE sampleRate][int32LE payloadBytes][float32LE PCM samples...]
	payload := make([]byte, 8+len(pcmFloats))
	binary.LittleEndian.PutUint32(payload[0:4], uint32(sampleRate))
	binary.LittleEndian.PutUint32(payload[4:8], uint32(len(pcmFloats)))
	copy(payload[8:], pcmFloats)

	for offset := 0; offset < len(payload); offset += wsFrameMaxBytes {
		end := offset + wsFrameMaxBytes
		if end > len(payload) {
			end = len(payload)
		}
		if err := conn.Write(callCtx, websocket.MessageBinary, payload[offset:end]); err != nil {
			return "", fmt.Errorf("erro ao enviar áudio: %w", err)
		}
	}

	_, msg, err := conn.Read(callCtx)
	if err != nil {
		return "", fmt.Errorf("erro ao ler transcrição: %w", err)
	}
	_ = conn.Write(callCtx, websocket.MessageText, []byte("Done"))

	var parsed struct {
		Text string `json:"text"`
	}
	if json.Unmarshal(msg, &parsed) == nil {
		return parsed.Text, nil
	}
	return string(msg), nil
}

// wavToFloat32Bytes extracts the sample rate and converts 16-bit PCM WAV samples to float32LE bytes.
func wavToFloat32Bytes(wav []byte) (int, []byte, error) {
	if len(wav) < 44 || string(wav[0:4]) != "RIFF" || string(wav[8:12]) != "WAVE" {
		return 0, nil, errors.New("cabeçalho WAV inválido")
	}
	sampleRate := int(binary.LittleEndian.Uint32(wav[24:28]))
	if sampleRate <= 0 {
		sampleRate = 16000
	}
	pcm := wav[44:]
	n := len(pcm) / 2
	out := make([]byte, n*4)
	for i := 0; i < n; i++ {
		s := int16(binary.LittleEndian.Uint16(pcm[i*2 : i*2+2]))
		f := float32(s) / 32768.0
		binary.LittleEndian.PutUint32(out[i*4:i*4+4], math.Float32bits(f))
	}
	return sampleRate, out, nil
}

func sherpaEnv(runtimeDir string) []string {
	libDir := filepath.Join(runtimeDir, "lib")
	binDir := filepath.Join(runtimeDir, "bin")
	env := append([]string(nil), os.Environ()...)
	switch runtime.GOOS {
	case "darwin":
		env = appendEnvPath(env, "DYLD_LIBRARY_PATH", libDir)
	case "windows":
		env = appendEnvPath(env, "PATH", libDir)
		env = appendEnvPath(env, "PATH", binDir)
	default:
		env = appendEnvPath(env, "LD_LIBRARY_PATH", libDir)
	}
	return env
}

func appendEnvPath(env []string, key, dir string) []string {
	prefix := key + "="
	for i, kv := range env {
		if strings.HasPrefix(kv, prefix) {
			env[i] = prefix + dir + string(os.PathListSeparator) + kv[len(prefix):]
			return env
		}
	}
	return append(env, prefix+dir)
}

func freeLocalPort() (int, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port, nil
}

func dialable(port int) bool {
	c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 150*time.Millisecond)
	if err != nil {
		return false
	}
	_ = c.Close()
	return true
}

func cleanTranscript(s string) string {
	lines := strings.Split(s, "\n")
	parts := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || line == "[BLANK_AUDIO]" {
			continue
		}
		parts = append(parts, line)
	}
	return strings.TrimSpace(strings.Join(parts, " "))
}
