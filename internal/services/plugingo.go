package services

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"luna/internal/proctree"
)

// Limits of a plugin's Go program (specs/plugins.md).
const (
	buildTimeout = 5 * time.Minute
	callTimeout  = 30 * time.Second
	maxLine      = 1 << 20
	maxStderr    = 4 << 10
)

// buildProgram compiles the Go program of a plugin into Luna's own folder, so
// that a binary shipped with the plugin is never the one run. Go does nothing
// when the code has not changed.
func (p *Plugins) buildProgram(id, folder string) (string, error) {
	compiler, err := exec.LookPath("go")
	if err != nil {
		compiler = "/usr/local/go/bin/go" // not in a desktop session's PATH
		if _, err := os.Stat(compiler); err != nil {
			return "", errors.New("precisa do Go instalado para compilar este plugin")
		}
	}
	bin := filepath.Join(filepath.Dir(p.dir), "plugin-bin", id)
	if runtime.GOOS == "windows" {
		bin += ".exe"
	}
	ctx, cancel := context.WithTimeout(context.Background(), buildTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, compiler, "build", "-o", bin, ".")
	cmd.Dir = filepath.Join(p.dir, id, filepath.FromSlash(folder))
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0", "GOTOOLCHAIN=local", "GOFLAGS=", "GOWORK=off")
	proctree.Contain(cmd)
	if out, err := cmd.CombinedOutput(); err != nil {
		text := strings.TrimSpace(string(out))
		if text == "" {
			text = err.Error()
		}
		return "", fmt.Errorf("não compilou: %.600s", text)
	}
	return bin, nil
}

type answer struct {
	ID     int             `json:"id"`
	Result json.RawMessage `json:"result"`
	Error  string          `json:"error"`
}

// program is a running plugin program: one JSON line per request and answer.
type program struct {
	stop    context.CancelFunc
	in      io.WriteCloser
	writeMu sync.Mutex // serializes NDJSON writes to r.in

	mu      sync.Mutex // the fields below
	next    int
	waiting map[int]chan answer
	stderr  []byte // its last words
	done    bool
}

// Write keeps the end of what the program printed on stderr.
func (r *program) Write(data []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.stderr = append(r.stderr, data...)
	if extra := len(r.stderr) - maxStderr; extra > 0 {
		r.stderr = r.stderr[extra:]
	}
	return len(data), nil
}

func startProgram(bin, dir string) (*program, error) {
	ctx, stop := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, bin)
	cmd.Dir = dir
	proctree.Contain(cmd)
	cmd.WaitDelay = time.Second
	r := &program{stop: stop, waiting: map[int]chan answer{}}
	cmd.Stderr = r
	in, err := cmd.StdinPipe()
	if err != nil {
		stop()
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		stop()
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		stop()
		return nil, err
	}
	r.in = in
	go r.read(cmd, out)
	return r, nil
}

func (r *program) read(cmd *exec.Cmd, out io.Reader) {
	lines := bufio.NewScanner(out)
	lines.Buffer(make([]byte, 64<<10), maxLine)
	for lines.Scan() {
		var a answer
		if json.Unmarshal(lines.Bytes(), &a) != nil {
			continue // a stray print
		}
		r.mu.Lock()
		if waiter, ok := r.waiting[a.ID]; ok {
			delete(r.waiting, a.ID)
			waiter <- a
		}
		r.mu.Unlock()
	}
	r.stop() // it ended, or sent a line too long to go on
	_ = cmd.Wait()
	r.mu.Lock()
	defer r.mu.Unlock()
	r.done = true
	for _, waiter := range r.waiting {
		close(waiter)
	}
}

func (r *program) stopped() error {
	return fmt.Errorf("o programa do plugin parou. %s", strings.TrimSpace(string(r.stderr)))
}

func (r *program) call(method string, params json.RawMessage, timeout time.Duration) (json.RawMessage, error) {
	r.mu.Lock()
	if r.done {
		defer r.mu.Unlock()
		return nil, r.stopped()
	}
	r.next++
	id := r.next
	r.mu.Unlock()
	line, err := json.Marshal(struct {
		ID     int             `json:"id"`
		Method string          `json:"method"`
		Params json.RawMessage `json:"params"`
	}{id, method, params})
	if err != nil {
		return nil, err
	}
	if len(line) >= maxLine {
		return nil, errors.New("pedido grande demais para o programa do plugin")
	}
	waiter := make(chan answer, 1)
	r.mu.Lock()
	if r.done {
		defer r.mu.Unlock()
		return nil, r.stopped()
	}
	r.waiting[id] = waiter
	r.mu.Unlock()
	// A program that stops reading must not hold the caller past the timeout,
	// while writeMu prevents concurrent JSON lines from interleaving on the pipe.
	go func() {
		r.writeMu.Lock()
		defer r.writeMu.Unlock()
		_, _ = r.in.Write(append(line, '\n'))
	}()
	select {
	case a, ok := <-waiter:
		if !ok {
			r.mu.Lock()
			defer r.mu.Unlock()
			return nil, r.stopped()
		}
		if a.Error != "" {
			return nil, errors.New(a.Error)
		}
		return a.Result, nil
	case <-time.After(timeout):
		r.mu.Lock()
		delete(r.waiting, id)
		r.mu.Unlock()
		return nil, errors.New("o programa do plugin não respondeu a tempo")
	}
}

// Call asks the program of a loaded plugin, with params and result in JSON.
func (p *Plugins) Call(id, method, params string) (string, error) {
	p.mu.Lock()
	running := p.programs[id]
	p.mu.Unlock()
	if running == nil {
		return "", errors.New("este plugin não tem um programa rodando")
	}
	if !json.Valid([]byte(params)) {
		return "", errors.New("parâmetros inválidos")
	}
	result, err := running.call(method, json.RawMessage(params), callTimeout)
	if len(result) == 0 {
		result = json.RawMessage("null")
	}
	return string(result), err
}

// Close ends the programs of every plugin.
func (p *Plugins) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, running := range p.programs {
		running.stop()
	}
	clear(p.programs)
}
