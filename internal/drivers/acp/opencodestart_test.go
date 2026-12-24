package acp

import (
	"context"
	"errors"
	"os/exec"
	"slices"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// OpenCode never opens a conversation when the user is out of inotify instances
// and its file watcher is on.
func TestOpenCodeRunsWithoutTheFileWatcher(t *testing.T) {
	if env := OpenCodeEnv(nil, false); !slices.Contains(env, "OPENCODE_DISABLE_FILEWATCHER=1") {
		t.Errorf("file watcher left on: %q", env)
	}
}

func TestAnAgentThatDoesNotAnswerIsATimeout(t *testing.T) {
	sleep, err := exec.LookPath("sleep")
	if err != nil {
		t.Skip(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	_, err = Driver{Path: sleep, Args: []string{"30"}}.Open(ctx, drivers.ConversationConfig{Dir: t.TempDir()})
	t.Log(err)
	if !errors.Is(err, core.ErrAgentTimeout) {
		t.Errorf("got %v", err)
	}
}
