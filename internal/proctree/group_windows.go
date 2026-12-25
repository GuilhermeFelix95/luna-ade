package proctree

import (
	"os"
	"os/exec"
	"strconv"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Lead makes cmd the leader of its own group. Set it before Start.
func Lead(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NEW_PROCESS_GROUP}
}

// Detach makes cmd outlive Luna, in a group of its own.
func Detach(cmd *exec.Cmd) { Lead(cmd) }

// Group is a job object: what joins it, and what that starts, ends with it.
type Group struct {
	mu   sync.Mutex
	job  windows.Handle
	proc *os.Process
}

// Join puts a started process in a job of its own. What the process starts
// before this call is found by parentage only.
func Join(p *os.Process) *Group {
	g := &Group{proc: p}
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return g
	}
	limits := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	limits.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	_, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&limits)), uint32(unsafe.Sizeof(limits)))
	if err == nil {
		var h windows.Handle
		h, err = windows.OpenProcess(windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, uint32(p.Pid))
		if err == nil {
			err = windows.AssignProcessToJobObject(job, h)
			_ = windows.CloseHandle(h)
		}
	}
	if err != nil {
		_ = windows.CloseHandle(job)
		return g
	}
	g.job = job
	return g
}

// Hangup and Terminate: Windows has no polite request for a program without a
// window of its own; closing its input or terminal comes first.
func (g *Group) Hangup()    {}
func (g *Group) Terminate() {}

// Kill ends the group at once.
func (g *Group) Kill() {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.job != 0 {
		_ = windows.TerminateJobObject(g.job, 1)
		return
	}
	_ = g.proc.Kill()
}

// Close releases the group, ending what is left in it.
func (g *Group) Close() {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.job != 0 {
		_ = windows.CloseHandle(g.job)
		g.job = 0
	}
}

func killLeader(p *os.Process) error { return p.Kill() }

func ask(int) {}

func force(pid int) {
	h, err := windows.OpenProcess(windows.PROCESS_TERMINATE, false, uint32(pid))
	if err != nil {
		return
	}
	defer func() { _ = windows.CloseHandle(h) }()
	_ = windows.TerminateProcess(h, 1)
}

func created(pid int) (string, bool) {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return "", false
	}
	defer func() { _ = windows.CloseHandle(h) }()
	var creation, exit, kernel, user windows.Filetime
	var code uint32
	const stillActive = 259
	if windows.GetProcessTimes(h, &creation, &exit, &kernel, &user) != nil ||
		windows.GetExitCodeProcess(h, &code) != nil || code != stillActive {
		return "", false
	}
	return strconv.FormatInt(creation.Nanoseconds(), 10), true
}

func children() map[int][]process {
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return nil
	}
	defer func() { _ = windows.CloseHandle(snapshot) }()
	found := map[int][]process{}
	entry := windows.ProcessEntry32{}
	entry.Size = uint32(unsafe.Sizeof(entry))
	for err = windows.Process32First(snapshot, &entry); err == nil; err = windows.Process32Next(snapshot, &entry) {
		pid, parent := int(entry.ProcessID), int(entry.ParentProcessID)
		start, ok := created(pid)
		if !ok {
			continue
		}
		// A parent younger than the child is a reused number, not the parent.
		if since, ok := created(parent); ok && len(since) == len(start) && since > start {
			continue
		}
		found[parent] = append(found[parent], process{pid, start})
	}
	return found
}

func (p process) alive() bool {
	start, ok := created(p.pid)
	return ok && start == p.start
}
