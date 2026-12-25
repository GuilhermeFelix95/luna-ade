//go:build !windows

package terminal

import (
	"errors"
	"os"
	"os/exec"

	"github.com/creack/pty"

	"luna/internal/proctree"
)

// session is a program running inside a pseudo terminal.
type session struct {
	cmd *exec.Cmd
	pty *os.File
	*proctree.Group
}

func start(path string, args []string, dir string, env []string, cols, rows uint16) (*session, error) {
	cmd := exec.Command(path, args...)
	cmd.Dir, cmd.Env = dir, env
	f, err := pty.StartWithSize(cmd, &pty.Winsize{Cols: cols, Rows: rows})
	if err != nil {
		return nil, err
	}
	return &session{cmd, f, proctree.Join(cmd.Process)}, nil
}

func (s *session) Read(p []byte) (int, error)  { return s.pty.Read(p) }
func (s *session) Write(p []byte) (int, error) { return s.pty.Write(p) }
func (s *session) Close() error                { return s.pty.Close() }

func (s *session) Resize(cols, rows uint16) error {
	return pty.Setsize(s.pty, &pty.Winsize{Cols: cols, Rows: rows})
}

// Wait reaps the program and returns its exit code.
func (s *session) Wait() int {
	err := s.cmd.Wait()
	var exit *exec.ExitError
	switch {
	case err == nil:
		return 0
	case errors.As(err, &exit):
		return exit.ExitCode()
	default:
		return -1
	}
}
