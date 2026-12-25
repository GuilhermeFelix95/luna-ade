package services

import (
	"context"
	"os"
	"sync"

	"luna/internal/core"
	"luna/internal/drivers"
)

// logins are the only commands the settings dialog can run. Claude is left
// out: Luna does not offer its login (specs/regras-de-negocio.md, rule 13).
var logins = map[string][]string{
	ProgramCodex:    {"login"},
	ProgramOpenCode: {"auth", "login", "--standalone"},

	ProgramAntigravity: {"login"},
}

// LoginSink receives what a login shows.
type LoginSink interface {
	LoginOutput(data []byte)
	LoginExit(code int)
}

// Login runs one CLI's own login command in a terminal, one at a time.
type Login struct {
	paths *Paths
	sink  LoginSink
	open  func(path string, args []string) drivers.Driver

	mu   sync.Mutex
	run  drivers.Terminal
	done chan struct{}
}

// NewLogin returns the login use case.
func NewLogin(paths *Paths, sink LoginSink, open func(string, []string) drivers.Driver) *Login {
	return &Login{paths: paths, sink: sink, open: open}
}

// Start ends any login still open and begins the program's.
func (l *Login) Start(program string, cols, rows uint16) error {
	args, ok := logins[program]
	if !ok {
		return core.ErrNotFound
	}
	path, err := l.paths.Find(program)
	if err != nil {
		return err
	}
	return l.start(path, args, nil, cols, rows)
}

func (l *Login) start(path string, args, extraEnv []string, cols, rows uint16) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	env := append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor")
	env = append(env, extraEnv...)
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stop()
	run, err := l.open(path, args).Start(context.Background(), drivers.StartConfig{
		Dir: home, Cols: cols, Rows: rows, Env: env,
	})
	if err != nil {
		return err
	}
	done := make(chan struct{})
	l.run, l.done = run, done
	go func() {
		defer close(done)
		for ev := range run.Events() {
			switch e := ev.(type) {
			case drivers.Output:
				l.sink.LoginOutput(e.Data)
			case drivers.Exit:
				l.sink.LoginExit(e.Code)
			}
		}
	}()
	return nil
}

// Write sends what the user typed.
func (l *Login) Write(data string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.run == nil {
		return core.ErrNotRunning
	}
	return l.run.Write([]byte(data))
}

// Stop ends the login, if one is running.
func (l *Login) Stop() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.stop()
}

// stop must be called with mu held.
func (l *Login) stop() {
	if l.run != nil {
		_ = l.run.Stop()
		<-l.done
		l.run = nil
	}
}
