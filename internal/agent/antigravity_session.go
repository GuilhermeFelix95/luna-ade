package agent

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os/exec"
	"strings"
	"sync"
	"time"
)

// antigravityIdle is how long an unused agy process is kept alive. The
// conversation is resumed by id afterwards.
const antigravityIdle = 2 * time.Minute

// AntigravitySession keeps one `agy --input-format stream-json` process alive
// across the turns of a Luna session, so only the first turn pays its startup.
// The zero value is ready; Close ends the process.
type AntigravitySession struct {
	mu    sync.Mutex // held for a whole turn
	proc  *agyProcess
	idle  *time.Timer
	since time.Time // end of the last turn
}

type agyProcess struct {
	key    string // binary, folder and flags it was started with
	conv   string // conversation it holds
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	stdout io.ReadCloser
	out    *bufio.Reader
	stderr tailBuffer
}

// Close ends the process, if any.
func (s *AntigravitySession) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.drop()
}

// drop lets the current process exit on its own. Callers hold s.mu.
func (s *AntigravitySession) drop() {
	if s.idle != nil {
		s.idle.Stop()
	}
	if s.proc != nil {
		go s.proc.reap()
		s.proc = nil
	}
}

// rest starts the idle countdown after a turn. Callers hold s.mu.
func (s *AntigravitySession) rest() {
	s.since = time.Now()
	if s.idle != nil {
		s.idle.Stop()
	}
	s.idle = time.AfterFunc(antigravityIdle, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		// A turn may have run while this callback waited for the lock.
		if time.Since(s.since) >= antigravityIdle {
			s.drop()
		}
	})
}

func startAgy(bin, dir string, args []string, conv string) (*agyProcess, error) {
	proc := &agyProcess{conv: conv}
	if conv != "" {
		args = append(args[:len(args):len(args)], "--conversation", conv)
	}
	proc.cmd = exec.Command(bin, args...)
	proc.cmd.Dir = dir
	proc.cmd.Env = filteredAntigravityEnv(proc.cmd.Environ())
	proc.cmd.Stderr = &proc.stderr
	proc.cmd.WaitDelay = 2 * time.Second // commands agy started may hold the pipes
	var err error
	if proc.stdin, err = proc.cmd.StdinPipe(); err != nil {
		return nil, err
	}
	if proc.stdout, err = proc.cmd.StdoutPipe(); err != nil {
		return nil, err
	}
	proc.out = bufio.NewReader(proc.stdout)
	return proc, proc.cmd.Start()
}

func (p *agyProcess) send(prompt string) error {
	line, err := json.Marshal(map[string]any{"event": "user", "message": map[string]string{"content": prompt}})
	if err != nil {
		return err
	}
	_, err = p.stdin.Write(append(line, '\n'))
	return err
}

// kill interrupts a turn; closing stdout unblocks the reader.
func (p *agyProcess) kill() {
	_ = p.cmd.Process.Kill()
	_ = p.stdout.Close()
}

// reap closes stdin, which ends agy, and kills it if it does not leave.
func (p *agyProcess) reap() {
	_ = p.stdin.Close()
	timer := time.AfterFunc(3*time.Second, p.kill)
	defer timer.Stop()
	_ = p.cmd.Wait()
}

// agyTurn reads the process output up to the turn's result event.
type agyTurn struct {
	out          *bufio.Reader
	pending      []byte
	lines        int
	done, result bool
}

func (t *agyTurn) Read(b []byte) (int, error) {
	if len(t.pending) == 0 {
		if t.done {
			return 0, io.EOF
		}
		line, err := t.out.ReadBytes('\n')
		var ev struct {
			Event string `json:"event"`
		}
		if json.Unmarshal(line, &ev) == nil && ev.Event == "result" {
			t.done, t.result = true, true
		}
		if err != nil {
			t.done = true
		}
		if len(line) == 0 {
			return 0, io.EOF
		}
		t.lines++
		t.pending = line
	}
	n := copy(b, t.pending)
	t.pending = t.pending[n:]
	return n, nil
}

// tailBuffer keeps the last bytes of stderr for error messages.
type tailBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *tailBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.buf.Write(p)
	if extra := b.buf.Len() - 4096; extra > 0 {
		b.buf.Next(extra)
	}
	return len(p), nil
}

func (b *tailBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return strings.ToValidUTF8(b.buf.String(), "")
}
