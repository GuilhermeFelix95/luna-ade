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
	Event  string          `json:"event"`
	Data   json.RawMessage `json:"data"`
}

// program is a running plugin program: one JSON line per request and answer.
type program struct {
	stop    context.CancelFunc
	in      io.WriteCloser
	onEvent func(event string, data json.RawMessage)

	writeMu     sync.Mutex
	writeCond   *sync.Cond
	writeQueue  [][]byte
	writeClosed bool

	mu      sync.Mutex // the fields below
	next    int
	waiting map[int]chan answer
	stderr  []byte // its last words
	done    bool
}

const maxWriteQueue = 1024

func (r *program) enqueue(line []byte) error {
	r.writeMu.Lock()
	if r.writeClosed {
		r.writeMu.Unlock()
		r.mu.Lock()
		defer r.mu.Unlock()
		return r.stopped()
	}
	if len(r.writeQueue) >= maxWriteQueue {
		r.writeMu.Unlock()
		return errors.New("fila de escrita do plugin cheia")
	}
	r.writeQueue = append(r.writeQueue, append(line, '\n'))
	r.writeCond.Signal()
	r.writeMu.Unlock()
	return nil
}

func (r *program) writeLoop() {
	defer func() { _ = r.in.Close() }()
	for {
		r.writeMu.Lock()
		for len(r.writeQueue) == 0 && !r.writeClosed {
			r.writeCond.Wait()
		}
		if len(r.writeQueue) == 0 && r.writeClosed {
			r.writeMu.Unlock()
			return
		}
		data := r.writeQueue[0]
		r.writeQueue = r.writeQueue[1:]
		r.writeMu.Unlock()
		if _, err := r.in.Write(data); err != nil {
			r.stop()
			return
		}
	}
}

func (r *program) closeWriter() {
	r.writeMu.Lock()
	if !r.writeClosed {
		r.writeClosed = true
		r.writeCond.Broadcast()
	}
	r.writeMu.Unlock()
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

func startProgram(bin, dir string, onEvent func(event string, data json.RawMessage)) (*program, error) {
	ctx, stop := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, bin)
	cmd.Dir = dir
	proctree.Contain(cmd)
	cmd.WaitDelay = time.Second
	r := &program{stop: stop, onEvent: onEvent, waiting: map[int]chan answer{}}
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
	r.writeCond = sync.NewCond(&r.writeMu)
	go r.writeLoop()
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
		if a.ID == 0 && a.Event != "" {
			if r.onEvent != nil {
				data := a.Data
				if len(data) == 0 {
					data = json.RawMessage("null")
				}
				r.onEvent(a.Event, data)
			}
			continue
		}
		r.mu.Lock()
		if waiter, ok := r.waiting[a.ID]; ok {
			delete(r.waiting, a.ID)
			waiter <- a
		}
		r.mu.Unlock()
	}
	r.stop() // it ended, or sent a line too long to go on
	r.closeWriter()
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
	return r.callContext(context.Background(), method, params, timeout)
}

func (r *program) callContext(ctx context.Context, method string, params json.RawMessage, timeout time.Duration) (json.RawMessage, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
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
	// Single writer goroutine serializes stdin without blocking call past timeout
	// or spawning unbounded goroutines.
	if err := r.enqueue(line); err != nil {
		r.mu.Lock()
		delete(r.waiting, id)
		r.mu.Unlock()
		return nil, err
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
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
	case <-ctx.Done():
		r.mu.Lock()
		delete(r.waiting, id)
		r.mu.Unlock()
		return nil, ctx.Err()
	case <-timer.C:
		r.mu.Lock()
		delete(r.waiting, id)
		r.mu.Unlock()
		return nil, errors.New("o programa do plugin não respondeu a tempo")
	}
}

// notify sends an NDJSON message without waiting for a response or timing out.
func (r *program) notify(method string, params json.RawMessage) error {
	r.mu.Lock()
	if r.done {
		defer r.mu.Unlock()
		return r.stopped()
	}
	r.mu.Unlock()
	line, err := json.Marshal(struct {
		Method string          `json:"method"`
		Params json.RawMessage `json:"params"`
	}{method, params})
	if err != nil {
		return err
	}
	if len(line) >= maxLine {
		return errors.New("pedido grande demais para o programa do plugin")
	}
	return r.enqueue(line)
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
	p.closed = true
	subs := make([]*driverSub, 0, len(p.driverSub))
	for k, sub := range p.driverSub {
		subs = append(subs, sub)
		delete(p.driverSub, k)
	}
	progs := make([]*program, 0, len(p.programs))
	for _, running := range p.programs {
		progs = append(progs, running)
	}
	clear(p.programs)
	mcpSrv := p.mcp
	p.mcp = nil
	p.mu.Unlock()
	mcpSrv.close()
	for _, sub := range subs {
		sub.close()
	}
	for _, running := range progs {
		running.closeWriter()
		running.stop()
	}
}
