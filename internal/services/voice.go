package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	voiceModelSetting    = "voice_model"
	voiceLanguageSetting = "voice_language"

	defaultVoiceModel    = "small"
	defaultVoiceLanguage = "pt"

	// whisperfile is a single cross-platform APE binary built on whisper.cpp.
	whisperfileVersion = "0.10.7"
	whisperfileURL     = "https://github.com/mozilla-ai/llamafile/releases/download/0.10.7/whisperfile-0.10.7"

	maxVoiceAudioBytes = 25 << 20 // 25 MiB WAV (~13 min at 16kHz mono PCM)
)

// VoiceModelSpec describes one downloadable GGML Whisper model.
type VoiceModelSpec struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Detail      string `json:"detail"`
	FileName    string `json:"fileName"`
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

// VoiceProgress is emitted while downloading the engine or model.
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
		ID:       "base",
		Name:     "Whisper Base (q5_1)",
		Detail:   "Ultra-leve e instantâneo para máquinas mais simples",
		FileName: "ggml-base-q5_1.bin",
		URL:      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin",
		SizeMB:   57,
	},
	{
		ID:          "small",
		Name:        "Whisper Small (q5_1)",
		Detail:      "Equilíbrio ideal entre velocidade e precisão em português",
		FileName:    "ggml-small-q5_1.bin",
		URL:         "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
		SizeMB:      181,
		Recommended: true,
	},
	{
		ID:       "turbo",
		Name:     "Whisper Large v3 Turbo (q5_0)",
		Detail:   "Máxima precisão em português e termos técnicos de código",
		FileName: "ggml-large-v3-turbo-q5_0.bin",
		URL:      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
		SizeMB:   547,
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

// Voice manages on-demand local speech-to-text using whisper.cpp (whisperfile).
type Voice struct {
	store voiceStore
	dir   string

	// OnProgress notifies the UI of download progress. Optional.
	OnProgress func(VoiceProgress)

	// Hooks for tests.
	httpClient *http.Client
	binaryURL  string
	catalog    []VoiceModelSpec
	runBinary  func(ctx context.Context, bin string, args []string) ([]byte, error)

	mu           sync.Mutex
	transcribeMu sync.Mutex
	downloading  bool
	stage       string
	progress    int
	lastErr     string
	cancelDL    context.CancelFunc
}

// NewVoice creates the local voice dictation service rooted at dir.
func NewVoice(store voiceStore, dir string) *Voice {
	return &Voice{
		store:      store,
		dir:        dir,
		httpClient: &http.Client{Timeout: 0},
		binaryURL:  whisperfileURL,
		catalog:    voiceCatalog,
		runBinary:  execWhisperBinary,
	}
}

func (v *Voice) binaryPath() string {
	name := "whisperfile"
	if runtime.GOOS == "windows" {
		name = "whisperfile.exe"
	}
	return filepath.Join(v.dir, name)
}

func (v *Voice) modelSpec(id string) (VoiceModelSpec, bool) {
	for _, m := range v.catalog {
		if m.ID == id {
			return m, true
		}
	}
	return VoiceModelSpec{}, false
}

func (v *Voice) modelPath(spec VoiceModelSpec) string {
	return filepath.Join(v.dir, "models", spec.FileName)
}

func fileReady(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir() && info.Size() > 0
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
	binOK := fileReady(v.binaryPath())
	selected := v.selectedModel()
	lang := v.selectedLanguage()

	models := make([]VoiceModelSpec, len(v.catalog))
	selectedInstalled := false
	for i, m := range v.catalog {
		m.Installed = fileReady(v.modelPath(m))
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

// SetModel selects the active Whisper model.
func (v *Voice) SetModel(modelID string) error {
	if _, ok := v.modelSpec(modelID); !ok {
		return fmt.Errorf("modelo de voz inválido: %s", modelID)
	}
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
	if v.store == nil {
		return nil
	}
	return v.store.SetSetting(voiceLanguageSetting, lang)
}

// CancelDownload aborts an active engine/model download if any.
func (v *Voice) CancelDownload() {
	v.mu.Lock()
	cancel := v.cancelDL
	v.mu.Unlock()
	if cancel != nil {
		cancel()
	}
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

// Download installs whisperfile (if missing) and the chosen GGML model, then selects it.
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

	needBin := !fileReady(v.binaryPath())
	needModel := !fileReady(v.modelPath(spec))

	if needBin {
		stage := "Baixando motor whisper.cpp…"
		v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: 0, Model: modelID})
		err := v.downloadFile(dlCtx, v.binaryURL, v.binaryPath(), 0o755, func(pct int) {
			total := pct
			if needModel {
				total = pct / 10 // engine is ~5MB, 0..10%
			}
			v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: total, Model: modelID})
		})
		if err != nil {
			msg := downloadErrMessage(err)
			v.emit(VoiceProgress{Downloading: false, Model: modelID, Error: msg})
			return err
		}
	}

	if needModel {
		stage := fmt.Sprintf("Baixando %s (~%d MB)…", spec.Name, spec.SizeMB)
		basePct := 0
		if needBin {
			basePct = 10
		}
		v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: basePct, Model: modelID})
		err := v.downloadFile(dlCtx, spec.URL, v.modelPath(spec), 0o644, func(pct int) {
			total := basePct + (pct*(100-basePct))/100
			v.emit(VoiceProgress{Downloading: true, Stage: stage, Progress: total, Model: modelID})
		})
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

	tmp := dest + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}

	cleanup := func() {
		_ = f.Close()
		_ = os.Remove(tmp)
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
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Chmod(tmp, perm); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}

// RemoveModel deletes a downloaded GGML model file from disk.
func (v *Voice) RemoveModel(modelID string) error {
	spec, ok := v.modelSpec(modelID)
	if !ok {
		return fmt.Errorf("modelo de voz inválido: %s", modelID)
	}
	if err := os.Remove(v.modelPath(spec)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Uninstall removes the local whisper.cpp binary and all downloaded models.
func (v *Voice) Uninstall() error {
	v.CancelDownload()
	if err := os.RemoveAll(v.dir); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Transcribe converts a base64-encoded 16kHz mono WAV clip into text using local whisper.cpp.
func (v *Voice) Transcribe(ctx context.Context, wavBase64, promptHint string) (string, error) {
	bin := v.binaryPath()
	if !fileReady(bin) {
		return "", errors.New("ditado por voz não instalado: baixe em Configurações › Voz")
	}
	spec, ok := v.modelSpec(v.selectedModel())
	if !ok {
		return "", errors.New("modelo de voz inválido")
	}
	model := v.modelPath(spec)
	if !fileReady(model) {
		return "", errors.New("modelo de voz não instalado: baixe em Configurações › Voz")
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

	tmp, err := os.CreateTemp("", "luna-voice-*.wav")
	if err != nil {
		return "", err
	}
	tmpPath := tmp.Name()
	defer func() { _ = os.Remove(tmpPath) }()

	if err := tmp.Chmod(0o600); err != nil {
		_ = tmp.Close()
		return "", err
	}
	if _, err := tmp.Write(raw); err != nil {
		_ = tmp.Close()
		return "", err
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}

	threads := runtime.NumCPU()
	if threads > 8 {
		threads = 8
	}
	if threads < 1 {
		threads = 1
	}

	args := []string{
		"-m", model,
		"-f", tmpPath,
		"-l", v.selectedLanguage(),
		"-t", strconv.Itoa(threads),
		"-nt",
		"-np",
		"-sns",
	}
	if hint := strings.TrimSpace(promptHint); hint != "" {
		if len(hint) > 200 {
			hint = hint[:200]
		}
		args = append(args, "--prompt", hint)
	}

	v.transcribeMu.Lock()
	defer v.transcribeMu.Unlock()

	runCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()

	out, err := v.runBinary(runCtx, bin, args)
	if err != nil {
		return "", err
	}
	return cleanTranscript(string(out)), nil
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

func execWhisperBinary(ctx context.Context, bin string, args []string) ([]byte, error) {
	out, err := runCmd(ctx, bin, args)
	if err != nil && runtime.GOOS != "windows" && errors.Is(err, syscall.ENOEXEC) {
		// Cosmopolitan APE binaries can be launched via /bin/sh when binfmt_misc is absent.
		shArgs := append([]string{bin}, args...)
		return runCmd(ctx, "/bin/sh", shArgs)
	}
	return out, err
}

func runCmd(ctx context.Context, name string, args []string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		detail := strings.TrimSpace(stderr.String())
		if detail != "" {
			return nil, fmt.Errorf("erro na transcrição: %s", detail)
		}
		return nil, fmt.Errorf("erro na transcrição: %w", err)
	}
	return stdout.Bytes(), nil
}
