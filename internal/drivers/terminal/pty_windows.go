package terminal

import (
	"errors"
	"os"
	"os/exec"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"

	"luna/internal/proctree"
)

// session is a program running inside a Windows pseudo console.
type session struct {
	in, out *os.File // what is typed, and what is shown
	process *os.Process
	*proctree.Group

	mu      sync.Mutex // the console
	console windows.Handle
}

// commandLine runs a batch file, as the ones npm installs, through cmd.exe.
func commandLine(path string, args []string) (string, error) {
	if err := proctree.SafeArgs(path, args); err != nil {
		return "", err
	}
	line := windows.ComposeCommandLine(append([]string{path}, args...))
	if proctree.Batch(path) {
		line = `cmd.exe /d /s /c "` + line + `"`
	}
	return line, nil
}

func environment(env []string) (*uint16, error) {
	if env == nil {
		return nil, nil
	}
	var block []uint16
	for _, entry := range env {
		u, err := windows.UTF16FromString(entry)
		if err != nil {
			return nil, err
		}
		block = append(block, u...)
	}
	block = append(block, 0)
	return &block[0], nil
}

func start(path string, args []string, dir string, env []string, cols, rows uint16) (*session, error) {
	found, err := exec.LookPath(path)
	if err != nil {
		return nil, err
	}
	line, err := commandLine(found, args)
	if err != nil {
		return nil, err
	}
	command, err := windows.UTF16PtrFromString(line)
	if err != nil {
		return nil, err
	}
	folder, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return nil, err
	}
	if dir == "" {
		folder = nil
	}
	block, err := environment(env)
	if err != nil {
		return nil, err
	}

	var inRead, inWrite, outRead, outWrite, console windows.Handle
	if err := windows.CreatePipe(&inRead, &inWrite, nil, 0); err != nil {
		return nil, err
	}
	if err := windows.CreatePipe(&outRead, &outWrite, nil, 0); err != nil {
		return nil, errors.Join(err, windows.CloseHandle(inRead), windows.CloseHandle(inWrite))
	}
	s := &session{in: os.NewFile(uintptr(inWrite), "pty-in"), out: os.NewFile(uintptr(outRead), "pty-out")}
	err = windows.CreatePseudoConsole(windows.Coord{X: int16(cols), Y: int16(rows)}, inRead, outWrite, 0, &console)
	// The console holds its own copies.
	_, _ = windows.CloseHandle(inRead), windows.CloseHandle(outWrite)
	if err != nil {
		return nil, errors.Join(err, s.in.Close(), s.out.Close())
	}
	s.console = console
	fail := func(err error) (*session, error) {
		windows.ClosePseudoConsole(console)
		return nil, errors.Join(err, s.in.Close(), s.out.Close())
	}

	attributes, err := windows.NewProcThreadAttributeList(1)
	if err != nil {
		return fail(err)
	}
	defer attributes.Delete()
	// The attribute's value is the handle itself, not its address.
	value := *(*unsafe.Pointer)(unsafe.Pointer(&console))
	if err := attributes.Update(windows.PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, value, unsafe.Sizeof(console)); err != nil {
		return fail(err)
	}
	startup := windows.StartupInfoEx{ProcThreadAttributeList: attributes.List()}
	startup.Cb = uint32(unsafe.Sizeof(startup))
	startup.Flags = windows.STARTF_USESTDHANDLES // none of Luna's own
	var info windows.ProcessInformation
	// Suspended until it is in the job, so nothing it starts escapes.
	err = windows.CreateProcess(nil, command, nil, nil, false,
		windows.EXTENDED_STARTUPINFO_PRESENT|windows.CREATE_UNICODE_ENVIRONMENT|windows.CREATE_SUSPENDED,
		block, folder, &startup.StartupInfo, &info)
	if err != nil {
		return fail(err)
	}
	defer func() { _, _ = windows.CloseHandle(info.Thread), windows.CloseHandle(info.Process) }()
	s.process, err = os.FindProcess(int(info.ProcessId))
	if err != nil {
		_ = windows.TerminateProcess(info.Process, 1)
		return fail(err)
	}
	s.Group = proctree.Join(s.process)
	if _, err := windows.ResumeThread(info.Thread); err != nil {
		s.Kill()
		s.Group.Close()
		return fail(err)
	}
	return s, nil
}

func (s *session) Read(p []byte) (int, error)  { return s.out.Read(p) }
func (s *session) Write(p []byte) (int, error) { return s.in.Write(p) }

// Hangup closes the console: its programs are told to leave, and reading ends
// once what they wrote has been read.
func (s *session) Hangup() {
	s.mu.Lock()
	console := s.console
	s.console = 0
	s.mu.Unlock()
	if console != 0 {
		windows.ClosePseudoConsole(console)
	}
}

func (s *session) Resize(cols, rows uint16) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.console == 0 {
		return os.ErrClosed
	}
	return windows.ResizePseudoConsole(s.console, windows.Coord{X: int16(cols), Y: int16(rows)})
}

func (s *session) Close() error {
	s.Hangup()
	s.Group.Close()
	return errors.Join(s.in.Close(), s.out.Close())
}

// Wait reaps the program and returns its exit code.
func (s *session) Wait() int {
	state, err := s.process.Wait()
	if err != nil {
		return -1
	}
	return state.ExitCode()
}
