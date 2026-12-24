package acp

import (
	"bytes"
	"os"
	"strconv"
	"syscall"
	"time"
)

// An agent may start processes outside its process group, which a group signal
// does not reach: opencode-cli acp starts its server in a session of its own.
// They are found by parentage while the agent is still alive, so nothing that
// Luna did not start is ever signalled.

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

// descendants lists everything started by pid, at any depth.
func descendants(pid int) []process {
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

// end asks the processes to finish and kills those that do not within grace.
func end(tree []process, grace time.Duration) {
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
