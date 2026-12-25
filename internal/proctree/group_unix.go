//go:build !windows

package proctree

import (
	"os"
	"os/exec"
	"syscall"
)

// Lead makes cmd the leader of its own group. Set it before Start.
func Lead(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }

// Detach makes cmd outlive Luna, in a session of its own.
func Detach(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true} }

// Group is what a started command and its children belong to.
type Group struct{ pid int }

// Join returns the group of a command that was started after Lead, or inside a
// terminal, which makes it a session leader.
func Join(p *os.Process) *Group { return &Group{p.Pid} }

// Hangup tells the group its terminal is gone.
func (g *Group) Hangup() { _ = syscall.Kill(-g.pid, syscall.SIGHUP) }

// Terminate asks the group to finish.
func (g *Group) Terminate() { _ = syscall.Kill(-g.pid, syscall.SIGTERM) }

// Kill ends the group at once.
func (g *Group) Kill() { _ = syscall.Kill(-g.pid, syscall.SIGKILL) }

// Close releases the group.
func (g *Group) Close() {}

func killLeader(p *os.Process) error { return syscall.Kill(-p.Pid, syscall.SIGKILL) }

func ask(pid int)   { _ = syscall.Kill(pid, syscall.SIGTERM) }
func force(pid int) { _ = syscall.Kill(pid, syscall.SIGKILL) }
