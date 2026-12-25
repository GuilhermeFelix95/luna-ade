//go:build linux && cliptest

package clipboard

import (
	"bytes"
	"runtime"
	"slices"
	"testing"
)

// Needs a display of its own, so that the user's clipboard is left alone:
//
//	gtk4-broadwayd :7 &
//	GDK_BACKEND=broadway BROADWAY_DISPLAY=:7 go test -tags cliptest ./internal/clipboard/
func TestACopiedImageAndFileAreRead(t *testing.T) {
	runtime.LockOSThread()
	if !testInit() {
		t.Skip("no display")
	}
	testPutImage()
	got := Read(testPump)
	t.Logf("image: %d bytes, files %q", len(got.PNG), got.Files)
	if !bytes.HasPrefix(got.PNG, []byte("\x89PNG")) || got.Files != nil {
		t.Error("the image did not come")
	}
	testPutFile("/etc/hostname")
	got = Read(testPump)
	t.Logf("file: %d bytes, files %q", len(got.PNG), got.Files)
	if !slices.Equal(got.Files, []string{"/etc/hostname"}) {
		t.Error("the file did not come")
	}
}
