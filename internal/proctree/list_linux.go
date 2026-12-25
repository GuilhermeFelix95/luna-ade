package proctree

import (
	"bytes"
	"os"
	"strconv"
)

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

func children() map[int][]process {
	entries, err := os.ReadDir("/proc")
	if err != nil {
		return nil
	}
	found := map[int][]process{}
	for _, e := range entries {
		child, err := strconv.Atoi(e.Name())
		if err != nil {
			continue
		}
		if parent, _, start, ok := stat(child); ok {
			found[parent] = append(found[parent], process{child, start})
		}
	}
	return found
}

func (p process) alive() bool {
	_, state, start, ok := stat(p.pid)
	return ok && start == p.start && state != "Z"
}
