package proctree

import (
	"fmt"

	"golang.org/x/sys/unix"
)

const zombie = 5 // SZOMB in sys/proc.h

func startOf(p *unix.KinfoProc) string {
	return fmt.Sprintf("%d.%d", p.Proc.P_starttime.Sec, p.Proc.P_starttime.Usec)
}

func children() map[int][]process {
	all, err := unix.SysctlKinfoProcSlice("kern.proc.all")
	if err != nil {
		return nil
	}
	found := map[int][]process{}
	for i := range all {
		p := &all[i]
		parent := int(p.Eproc.Ppid)
		found[parent] = append(found[parent], process{int(p.Proc.P_pid), startOf(p)})
	}
	return found
}

func (p process) alive() bool {
	info, err := unix.SysctlKinfoProc("kern.proc.pid", p.pid)
	return err == nil && info.Proc.P_stat != zombie && startOf(info) == p.start
}
