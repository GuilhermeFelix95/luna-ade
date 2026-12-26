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

type incrementalMemStore struct {
	settings
	appends int
	rows    map[string][]string
}

func (s *incrementalMemStore) AppendNativeMessages(sessionID string, startIdx int, payloads []string) error {
	s.appends++
	if s.rows == nil {
		s.rows = map[string][]string{}
	}
	if startIdx == 0 {
		s.rows[sessionID] = append([]string(nil), payloads...)
		return nil
	}
	cur := s.rows[sessionID]
	if startIdx < len(cur) {
		cur = cur[:startIdx]
	}
	s.rows[sessionID] = append(cur, payloads...)
	return nil
}

func (s *incrementalMemStore) LoadNativeMessages(sessionID string) ([]string, error) {
	return s.rows[sessionID], nil
}

func TestIncrementalCheckpointAppendsOnlyNewMessagesAndResumesAfterCrash(t *testing.T) {
	db := &incrementalMemStore{settings: settings{}}
	m1 := []agent.Message{{Role: "user", Text: "first"}}
	n, err := saveHistoryIncremental(db, "s1", m1, 0)
	if err != nil || n != 1 {
		t.Fatalf("first save = (%d, %v)", n, err)
	}
	m2 := append(m1, agent.Message{
		Role:  "assistant",
		Calls: []agent.Call{{ID: "c1", Name: "read", Arguments: json.RawMessage(`{}`)}},
	})
	n, err = saveHistoryIncremental(db, "s1", m2, n)
	if err != nil || n != 2 || len(db.rows["s1"]) != 2 {
		t.Fatalf("second save = (%d, %v), rows=%d", n, err, len(db.rows["s1"]))
	}
	// Simulate crash before tool result is saved: resume repairs interrupted call.
	got, resumed, err := loadHistory(db, "s1", "native:s1", "")
	if err != nil || !resumed || len(got) != 3 || got[2].CallID != "c1" {
		t.Fatalf("resumed = (%+v, %v, %v)", got, resumed, err)
	}
}
