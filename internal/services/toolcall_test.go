package services

import (
	"strings"
	"testing"

	"luna/internal/core"
)

func TestToolDetailsImagesAndSeparateMessagesAreKept(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.ImageDir = t.TempDir()
	v := f.conversation(t)
	if err := f.sessions.Prompt(v.ID, "details"); err != nil {
		t.Fatal(err)
	}
	f.until(t, v.ID, core.StatusIdle)
	items, err := f.sessions.History(v.ID)
	if err != nil {
		t.Fatal(err)
	}
	var tool core.Item
	var messages []string
	for _, it := range items {
		t.Logf("%+v", it)
		switch it.Type {
		case core.ItemTool:
			tool = it
		case core.ItemMessage:
			messages = append(messages, it.Text)
		}
	}
	if tool.Input != "ls plugins" || tool.Output != "notas" || len(tool.Images) != 1 {
		t.Fatalf("tool %+v", tool)
	}
	if strings.Join(messages, "|") != "primeira|segunda" {
		t.Fatalf("messages %q", messages)
	}
	if data, ok := ReadImage(f.sessions.ImageDir, tool.Images[0]); !ok || !strings.HasPrefix(string(data), "\x89PNG") {
		t.Fatal("the picture cannot be read back")
	}
	if _, ok := ReadImage(f.sessions.ImageDir, "../"+tool.Images[0]); ok {
		t.Fatal("a name outside the folder was read")
	}
}
