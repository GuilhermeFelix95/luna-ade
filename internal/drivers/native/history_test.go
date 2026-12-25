package native

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/agent"
)

type settings map[string]string

func (s settings) NativeState(id, field string) (string, error) { return s[id+":"+field], nil }
func (s settings) SetNativeState(id, field, v string) error     { s[id+":"+field] = v; return nil }
func TestHistoryRepairsInterruptedToolWithoutRepeatingIt(t *testing.T) {
	db := settings{}
	history := []agent.Message{{Role: "user", Text: "do it"}, {Role: "assistant", Calls: []agent.Call{{ID: "one", Name: "write", Arguments: json.RawMessage(`{}`)}, {ID: "two", Name: "command", Arguments: json.RawMessage(`{}`)}}}, {Role: "tool", CallID: "one", Text: "done"}}
	if err := saveHistory(db, "s1", history); err != nil {
		t.Fatal(err)
	}
	got, resumed, err := loadHistory(db, "s1", "native:s1", "")
	if err != nil || !resumed || len(got) != 4 || got[3].CallID != "two" || !strings.Contains(got[3].Text, "interrompida") {
		t.Fatalf("history=%+v resumed=%v err=%v", got, resumed, err)
	}
}
func TestHistoryStoresImageReferenceAndRejectsOutsidePath(t *testing.T) {
	db := settings{}
	dir := t.TempDir()
	path := filepath.Join(dir, "img.png")
	data := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0}
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	history := []agent.Message{{Role: "user", Images: []agent.Image{{Mark: "img1", Mime: "image/png", Path: path, Data: data}}}}
	if err := saveHistory(db, "s1", history); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(db["s1:history"], "iVBOR") {
		t.Fatal("image data written into settings")
	}
	got, ok, err := loadHistory(db, "s1", "native:s1", dir)
	if err != nil || !ok || string(got[0].Images[0].Data) != string(data) {
		t.Fatalf("image not restored: %v", err)
	}
	if _, _, err = loadHistory(db, "s1", "native:s1", t.TempDir()); err == nil {
		t.Fatal("outside image accepted")
	}
}

func TestRewindAndBranchHistory(t *testing.T) {
	history := []agent.Message{
		{ID: "m1", Role: "user", Text: "one"},
		{ID: "m2", ParentID: "m1", Role: "assistant", Calls: []agent.Call{{ID: "c1", Name: "read_file", Arguments: json.RawMessage(`{}`)}}},
		{ID: "m3", ParentID: "m2", Role: "tool", CallID: "c1", Text: "content"},
		{ID: "m4", ParentID: "m3", Role: "assistant", Text: "done"},
	}
	rewound := rewindHistory(history, 2)
	if len(rewound) != 3 || rewound[2].Role != "tool" || rewound[2].CallID != "c1" {
		t.Fatalf("expected repaired tool result on rewind, got %+v", rewound)
	}
	branch, ok := branchHistory(history, "m1")
	if !ok || len(branch) != 1 || branch[0].ID != "m1" {
		t.Fatalf("unexpected branch: ok=%v branch=%+v", ok, branch)
	}
	if _, ok := branchHistory(history, "missing"); ok {
		t.Fatal("expected missing ID to return false")
	}
}
