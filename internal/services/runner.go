package services

import (
	"context"
	"errors"
	"os"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

const (
	// flushEvery keeps the UI at about 60 output events per second.
	flushEvery = 16 * time.Millisecond
	maxChunk   = 256 * 1024
	// maxHistory is the output kept in memory per session; it is never saved.
	maxHistory = 1024 * 1024
)

// Sink receives output and status changes. seq grows with each chunk of a
// session, so a viewer can join its history with what arrives later.
type Sink interface {
	Output(sessionID string, seq uint64, data []byte)
	Status(sessionID, status string, exitCode int)
	// ShellExit reports the end of a conversation session's shell, which does
	// not change the session's status.
	ShellExit(sessionID string, exitCode int)
	Item(sessionID string, item core.Item)
	Context(sessionID string, usage core.ContextUsage)
	Billing(sessionID string, usage core.AgentUsage)
	// Queue reports the messages waiting; Returned gives back unsent ones.
	Queue(sessionID string, texts []string)
	Returned(sessionID string, messages []core.Message)
}

// DeltaSink is an optional extension of Sink that receives incremental text
// deltas instead of the full accumulated text on every streaming tick.
type DeltaSink interface {
	ItemDelta(sessionID string, delta core.ItemDelta)
}

// Snapshot is the output of a session up to Seq.
type Snapshot struct {
	Seq      uint64
	Data     []byte
	ExitCode *int // nil while running, or if the session never ran
}

type live struct {
	shell   bool
	run     drivers.Terminal
	done    chan struct{} // closed when the forwarder returns
	history []byte
	seq     uint64
	exit    *int
	// What says which conversation the CLI created: who ran, where, since when.
	agent, dir string
	started    time.Time
	shared     bool // another run of the same CLI was in the folder meanwhile
}

// Start opens the session's terminal in its worktree, replacing any previous
// one: the agent CLI, or a shell for a conversation session.
func (s *Sessions) Start(ctx context.Context, id string, cols, rows uint16) error {
	if hold, err := s.prepareCLI(ctx, id); hold || err != nil {
		return err
	}
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	v, p, err := s.load(id)
	if err != nil {
		return err
	}
	if err := s.workdir(v, p); err != nil {
		return err
	}
	s.stop(id)
	shell := s.isChatAgent(v.AgentID)
	driver := s.agents.CLIs[v.AgentID]
	if shell {
		driver = s.agents.Shell
	}
	if driver == nil {
		return core.ErrAgentNotFound
	}
	var args []string
	if !shell {
		if args, err = s.resumeArgs(v); err != nil {
			return err
		}
	}
	started := time.Now()
	run, err := driver.Start(ctx, drivers.StartConfig{Args: args,
		Dir:  v.Worktree,
		Env:  append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor"),
		Cols: cols,
		Rows: rows,
	})
	if err != nil {
		if !shell {
			s.setStatus(id, core.StatusError, -1)
		}
		return err
	}
	s.mu.Lock()
	l := &live{shell: shell, run: run, done: make(chan struct{}),
		agent: v.AgentID, dir: v.Worktree, started: started}
	for _, other := range s.liv {
		if !shell && !other.shell && other.exit == nil && other.agent == l.agent && other.dir == l.dir {
			other.shared, l.shared = true, true
		}
	}
	if old := s.liv[id]; old != nil {
		l.seq = old.seq
	}
	s.liv[id] = l
	s.mu.Unlock()
	if !shell {
		s.setStatus(id, core.StatusRunning, 0)
	}
	go s.forward(id, l)
	return nil
}

// prepareCLI prepares the copy of a terminal session before its CLI opens in it.
// A conversation does it when its agent opens. hold means the CLI must not be
// opened by this call: the user stopped the preparation, or the call that is
// already preparing will open it.
func (s *Sessions) prepareCLI(ctx context.Context, id string) (hold bool, err error) {
	v, err := s.store.Session(id)
	if err != nil || !core.IsTerminal(v.AgentID) {
		return false, err
	}
	if due, err := s.store.Setting(prepDue + id); err != nil || due == "" {
		return false, err
	}
	s.mu.Lock()
	busy := s.preps[id] != nil
	s.mu.Unlock()
	if busy {
		return true, nil
	}
	s.setStatus(id, core.StatusStarting, 0)
	if _, err := s.prepare(ctx, v); err != nil {
		s.setStatus(id, core.StatusExited, -1)
		if errors.Is(err, context.Canceled) {
			return true, nil
		}
		s.notice(id, NoticeError)
		return true, err
	}
	return false, nil
}

// forward batches output so a chatty process cannot flood the UI.
func (s *Sessions) forward(id string, l *live) {
	defer close(l.done)
	var pending []byte
	var tick <-chan time.Time
	flush := func() {
		if len(pending) > 0 {
			s.sink.Output(id, s.record(l, pending), pending)
		}
		pending, tick = nil, nil
	}
	events := l.run.Events()
	for {
		select {
		case ev, ok := <-events:
			if !ok {
				flush()
				return
			}
			switch e := ev.(type) {
			case drivers.Output:
				pending = append(pending, e.Data...)
				if len(pending) >= maxChunk {
					flush()
				} else if tick == nil {
					tick = time.After(flushEvery)
				}
			case drivers.Exit:
				flush()
				s.mu.Lock()
				l.exit = &e.Code
				shared := l.shared
				s.mu.Unlock()
				if !l.shell {
					// Before the status: a restart must find it saved.
					s.capture(id, l.agent, l.dir, l.started, shared)
				}
				if l.shell {
					s.sink.ShellExit(id, e.Code)
				} else {
					s.setStatus(id, core.StatusExited, e.Code)
					s.notice(id, NoticeExit)
				}
			}
		case <-tick:
			flush()
		}
	}
}

func (s *Sessions) record(l *live, data []byte) uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	l.history = append(l.history, data...)
	if len(l.history) > 2*maxHistory {
		trimmed := make([]byte, maxHistory)
		copy(trimmed, l.history[len(l.history)-maxHistory:])
		l.history = trimmed
	}
	l.seq++
	return l.seq
}

func (s *Sessions) setStatus(id, status string, code int) {
	_ = s.store.SetStatus(id, status, now())
	s.sink.Status(id, status, code)
}

// Attach returns what a viewer needs to show a session.
func (s *Sessions) Attach(id string) Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	l := s.liv[id]
	if l == nil {
		return Snapshot{}
	}
	return Snapshot{Seq: l.seq, Data: append([]byte(nil), l.history...), ExitCode: l.exit}
}

func (s *Sessions) running(id string) (drivers.Terminal, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if l := s.liv[id]; l != nil && l.exit == nil {
		return l.run, nil
	}
	return nil, core.ErrNotRunning
}

// Write sends keyboard input to the session's process.
func (s *Sessions) Write(id, data string) error {
	run, err := s.running(id)
	if err != nil {
		return err
	}
	return run.Write([]byte(data))
}

// Resize tells the process the new terminal size.
func (s *Sessions) Resize(id string, cols, rows uint16) error {
	run, err := s.running(id)
	if err != nil {
		return err
	}
	return run.Resize(cols, rows)
}

// Stop ends the session's process, keeping its worktree.
func (s *Sessions) Stop(id string) {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	s.stop(id)
}

// stop must be called with ops held.
func (s *Sessions) stop(id string) {
	s.mu.Lock()
	l := s.liv[id]
	s.mu.Unlock()
	if l != nil {
		_ = l.run.Stop()
		<-l.done
	}
}

// Shutdown ends every process.
func (s *Sessions) Shutdown() {
	s.catalog.Lock()
	s.cancel()
	s.catalog.Unlock()
	s.visibleMu.Lock()
	w := s.watcher
	s.watcher = nil
	s.visibleMu.Unlock()
	w.close()
	_ = s.store.CompactIfNeeded()
	s.mu.Lock()   // no spare is being started past this point
	s.mu.Unlock() //nolint:staticcheck
	s.background.Wait()
	s.mu.Lock()
	seen := map[string]struct{}{}
	for id := range s.liv {
		seen[id] = struct{}{}
	}
	for id := range s.chats {
		seen[id] = struct{}{}
	}
	s.mu.Unlock()
	for id := range seen {
		op := s.sessionOpLock(id)
		op.Lock()
		s.StopPrep(id)
		s.stop(id)
		s.closeChat(id)()
		op.Unlock()
	}
	s.mu.Lock()
	qs := s.questions
	s.questions = nil
	s.mu.Unlock()
	if qs != nil {
		qs.close()
	}
}
