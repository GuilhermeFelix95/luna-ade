package proctree

import (
	"errors"
	"path/filepath"
	"runtime"
	"strings"
)

// ErrShellArgument refuses an argument a Windows batch file would hand to the
// command interpreter.
var ErrShellArgument = errors.New("argumento com caractere que o Windows interpretaria como comando")

// Batch says path is a Windows batch file, as the ones npm installs.
func Batch(path string) bool {
	ext := strings.ToLower(filepath.Ext(path))
	return ext == ".cmd" || ext == ".bat"
}

// SafeArgs checks what is about to be given to path. Luna never uses a shell,
// but Windows runs a batch file through one.
func SafeArgs(path string, args []string) error {
	if runtime.GOOS != "windows" || !Batch(path) {
		return nil
	}
	for _, arg := range args {
		if strings.ContainsAny(arg, "&|<>^%!\"\r\n") {
			return ErrShellArgument
		}
	}
	return nil
}
