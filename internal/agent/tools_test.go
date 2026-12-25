package agent

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestFileToolsCreateFoldersAndReadInPages(t *testing.T) {
	dir := t.TempDir()
	w, err := OpenWorkspace(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	ctx := context.Background()
	content, _ := json.Marshal(strings.Repeat("linha\n", 2500))
	if _, err = w.write(ctx, json.RawMessage(`{"path":"a/b/c.txt","content":`+string(content)+`}`)); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(filepath.Join(dir, "a/b/c.txt"))
	if err != nil || info.Mode().Perm()&0o044 == 0 {
		t.Fatalf("mode=%v err=%v", info.Mode(), err)
	}
	first, err := w.read(ctx, json.RawMessage(`{"path":"a/b/c.txt"}`))
	if err != nil || !strings.HasSuffix(first, "[linhas 1-2000 de 2500; continue com offset=2001]") {
		t.Fatalf("err=%v tail=%q", err, first[len(first)-80:])
	}
	rest, err := w.read(ctx, json.RawMessage(`{"path":"a/b/c.txt","offset":2499,"limit":5}`))
	if err != nil || rest != "linha\nlinha\n\n[linhas 2499-2500 de 2500]" {
		t.Fatalf("rest=%q err=%v", rest, err)
	}
}

func TestCommandOutputKeepsStartAndEnd(t *testing.T) {
	out := &boundedOutput{}
	for _, part := range []string{"inicio", strings.Repeat("x", maxCommandOutput), "erro final"} {
		_, _ = out.Write([]byte(part))
	}
	got := out.String()
	if !strings.HasPrefix(got, "inicio") || !strings.HasSuffix(got, "erro final") || !strings.Contains(got, "bytes omitidos") {
		t.Fatal("start or end lost")
	}
}

func TestDelegateQueuesTasksBeyondTheConcurrency(t *testing.T) {
	var running, peak, done atomic.Int32
	provider := pulseProvider(func() {
		now := running.Add(1)
		for old := peak.Load(); now > old && !peak.CompareAndSwap(old, now); old = peak.Load() {
		}
		time.Sleep(20 * time.Millisecond)
		running.Add(-1)
		done.Add(1)
	})
	tool := DelegateTool(provider, nil, nil, 2, nil, nil, nil, nil, nil)
	if _, err := tool.Run(context.Background(), json.RawMessage(`{"tasks":["1","2","3","4","5"]}`)); err != nil {
		t.Fatal(err)
	}
	if done.Load() != 5 || peak.Load() != 2 {
		t.Fatalf("done=%d peak=%d", done.Load(), peak.Load())
	}
	if _, err := tool.Run(context.Background(), json.RawMessage(`{"tasks":["1","2","3","4","5","6","7","8","9"]}`)); err == nil || !strings.Contains(err.Error(), "1 to 8") {
		t.Fatalf("err=%v", err)
	}
}

type pulseProvider func()

func (f pulseProvider) Complete(context.Context, []Message, []Tool) (Message, error) {
	f()
	return Message{Text: "ok"}, nil
}
