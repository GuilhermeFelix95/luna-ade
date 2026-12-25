// Package proctree ends what a program started, at any depth.
//
// A program may start processes outside its process group, which a group signal
// does not reach: opencode-cli starts its server in a session of its own. They
// are found by parentage while the program is still alive, so nothing that Luna
// did not start is ever signalled.
package proctree

import (
	"os/exec"
	"time"
)

// Contain makes the cancellation of the command's context end everything it
// started. Set it before Start, on a command made with exec.CommandContext.
func Contain(cmd *exec.Cmd) {
	Lead(cmd)
	cmd.Cancel = func() error {
		tree := Descendants(cmd.Process.Pid) // before they lose their parent
		err := killLeader(cmd.Process)
		tree.End(0)
		return err
	}
}

// process is one instance of a pid: the start time tells a reused pid apart.
type process struct {
	pid   int
	start string
}

// Tree is a set of processes seen alive.
type Tree []process

// Descendants lists everything started by pid, at any depth.
func Descendants(pid int) Tree {
	children := children()
	found := children[pid]
	for i := 0; i < len(found); i++ {
		found = append(found, children[found[i].pid]...)
	}
	return found
}

// End asks the processes to finish and kills those that do not within grace.
func (tree Tree) End(grace time.Duration) {
	signal := func(send func(int)) (left int) {
		for _, p := range tree {
			if p.alive() {
				left++
				send(p.pid)
			}
		}
		return left
	}
	if signal(ask) == 0 {
		return
	}
	for deadline := time.Now().Add(grace); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if signal(func(int) {}) == 0 {
			return
		}
	}
	signal(force)
}
