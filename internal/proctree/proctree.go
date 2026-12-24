// Package proctree ends what a program started, at any depth.
//
// A program may start processes outside its process group, which a group signal
// does not reach: opencode-cli starts its server in a session of its own. They
// are found by parentage while the program is still alive, so nothing that Luna
// did not start is ever signalled.
package proctree

import (
	"bytes"
	"os"
	"os/exec"
	"strconv"
	"syscall"
	"time"
)

// Contain makes the cancellation of the command's context end everything it
// started. Set it before Start, on a command made with exec.CommandContext.
func Contain(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		tree := Descendants(cmd.Process.Pid) // before they lose their parent
		err := syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		tree.End(0)
		return err
	}
}

// process is one instance of a pid: the start time tells a reused pid apart.
type process struct {
	pid   int
	start string
}

// stat reads the parent, state and start time of a process from /proc.
func stat(pid int) (parent int, state, start string, ok bool) {
	data, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	if err != nil {
		return 0, "", "", false
	}
	// The name, in parentheses, may hold spaces: fields count from after it.
	fields := bytes.Fields(data[bytes.LastIndexByte(data, ')')+1:])
	if len(fields) < 20 {
		return 0, "", "", false
	}
	parent, err = strconv.Atoi(string(fields[1]))
	return parent, string(fields[0]), string(fields[19]), err == nil
}

// Tree is a set of processes seen alive.
type Tree []process

// Descendants lists everything started by pid, at any depth.
func Descendants(pid int) Tree {
	entries, err := os.ReadDir("/proc")
	if err != nil {
		return nil
	}
	children := map[int][]process{}
	for _, e := range entries {
		child, err := strconv.Atoi(e.Name())
		if err != nil {
			continue
		}
		if parent, _, start, ok := stat(child); ok {
			children[parent] = append(children[parent], process{child, start})
		}
	}
	found := children[pid]
	for i := 0; i < len(found); i++ {
		found = append(found, children[found[i].pid]...)
	}
	return found
}

func (p process) alive() bool {
	_, state, start, ok := stat(p.pid)
	return ok && start == p.start && state != "Z"
}

// End asks the processes to finish and kills those that do not within grace.
func (tree Tree) End(grace time.Duration) {
	signal := func(sig syscall.Signal) (left int) {
		for _, p := range tree {
			if p.alive() {
				left++
				_ = syscall.Kill(p.pid, sig)
			}
		}
		return left
	}
	if signal(syscall.SIGTERM) == 0 {
		return
	}
	for deadline := time.Now().Add(grace); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if signal(0) == 0 {
			return
		}
	}
	signal(syscall.SIGKILL)
}
