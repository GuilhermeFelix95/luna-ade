package main

import "golang.org/x/sys/windows"

// preparePlatform gives Luna one hidden console that the programs it runs
// share; without it each git or agent call flashes a window of its own.
func preparePlatform() {
	kernel := windows.NewLazySystemDLL("kernel32.dll")
	if window, _, _ := kernel.NewProc("GetConsoleWindow").Call(); window != 0 {
		return // started from a terminal
	}
	if ok, _, _ := kernel.NewProc("AllocConsole").Call(); ok == 0 {
		return
	}
	if window, _, _ := kernel.NewProc("GetConsoleWindow").Call(); window != 0 {
		const hide = 0
		_, _, _ = windows.NewLazySystemDLL("user32.dll").NewProc("ShowWindow").Call(window, hide)
	}
}
