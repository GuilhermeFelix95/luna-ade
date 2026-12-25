package terminal

import (
	"bytes"
	"context"
	"os"
	"testing"
	"time"

	"luna/internal/drivers"
)

func TestAProgramRunsInAPseudoConsoleAndIsStopped(t *testing.T) {
	start := func(args ...string) drivers.Terminal {
		term, err := Driver{Path: "cmd.exe", Args: args}.Start(context.Background(),
			drivers.StartConfig{Dir: t.TempDir(), Env: os.Environ(), Cols: 80, Rows: 24})
		if err != nil {
			t.Fatal(err)
		}
		return term
	}
	collect := func(term drivers.Terminal) (string, int) {
		var out bytes.Buffer
		deadline := time.After(20 * time.Second)
		for {
			select {
			case ev := <-term.Events():
				switch e := ev.(type) {
				case drivers.Output:
					out.Write(e.Data)
				case drivers.Exit:
					return out.String(), e.Code
				}
			case <-deadline:
				t.Fatalf("no exit; output so far: %q", out.String())
			}
		}
	}

	out, code := collect(start("/d", "/c", "echo luna-conpty"))
	if code != 0 || !bytes.Contains([]byte(out), []byte("luna-conpty")) {
		t.Fatalf("code %d, output %q", code, out)
	}

	open := start("/d")
	if err := open.Resize(100, 30); err != nil {
		t.Fatal(err)
	}
	stopped := make(chan error, 1)
	go func() { stopped <- open.Stop() }()
	collect(open)
	select {
	case err := <-stopped:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(20 * time.Second):
		t.Fatal("Stop did not return")
	}
}
