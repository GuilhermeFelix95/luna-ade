package services

import (
	"context"
	"errors"
	"unsafe"

	"golang.org/x/sys/windows"
)

var fileOperation = windows.NewLazySystemDLL("shell32.dll").NewProc("SHFileOperationW")

// shFileOp is SHFILEOPSTRUCTW.
type shFileOp struct {
	window   uintptr
	function uint32
	from, to *uint16
	flags    uint16
	aborted  int32
	mappings uintptr
	title    *uint16
}

// moveToTrash sends path to the Recycle Bin. A file too big for it is kept:
// the shell is told to fail instead of deleting for good.
func moveToTrash(_ context.Context, path string) error {
	const (
		remove       = 3
		silent       = 0x0004
		noConfirm    = 0x0010
		allowUndo    = 0x0040
		noErrorUI    = 0x0400
		wantNukeWarn = 0x4000
	)
	from, err := windows.UTF16FromString(path)
	if err != nil {
		return err
	}
	from = append(from, 0) // the list ends with two zeros
	op := shFileOp{function: remove, from: &from[0], flags: silent | noConfirm | allowUndo | noErrorUI | wantNukeWarn}
	if code, _, _ := fileOperation.Call(uintptr(unsafe.Pointer(&op))); code != 0 || op.aborted != 0 {
		return errors.New("the Recycle Bin refused the file")
	}
	return nil
}
