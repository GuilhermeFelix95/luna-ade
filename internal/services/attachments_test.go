package services

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
)

func TestAttachmentsGoWhereTheyAreMarkedAndLeaveWithTheSession(t *testing.T) {
	f := newFixture(t, "true")
	f.sessions.ImageDir = t.TempDir()
	v := f.conversation(t)
	s := f.sessions

	// The kind comes from the content, and the name cannot leave its folder.
	picture, err := s.Keep("../foto.txt", strings.NewReader("\x89PNG\r\n\x1a\nxx"))
	if err != nil || !picture.Image || picture.Name != "..foto.txt" {
		t.Fatalf("picture: %+v, %v", picture, err)
	}
	log, err := s.Keep("erro.png", strings.NewReader("not a picture"))
	if err != nil || log.Image {
		t.Fatalf("log: %+v, %v", log, err)
	}
	if _, err := s.Keep("big", strings.NewReader(strings.Repeat("x", maxAttachment+1))); !errors.Is(err, core.ErrTooBig) {
		t.Fatalf("big: %v", err)
	}
	unused, err := s.Keep("sobra", strings.NewReader("x"))
	if err != nil {
		t.Fatal(err)
	}
	picture.Mark, log.Mark, unused.Mark = "img1", "arq1", "arq2"
	forged := core.Attached{ID: "../../etc", Mark: "arq3"}
	if err := s.Prompt(v.ID, "[arq3]", forged); !errors.Is(err, core.ErrNotFound) {
		t.Fatalf("forged: %v", err)
	}

	if err := s.Prompt(v.ID, "blocks [img1] e [arq1] fim", log, picture, unused); err != nil {
		t.Fatal(err)
	}
	want := "(blocks [img1])(picture image/png)( e [arq1])(link erro.png)( fim)"
	eventually(t, "the blocks in order", func() bool {
		return strings.Contains(f.history(t, v.ID), want)
	})
	items, err := s.store.Items(v.ID)
	if err != nil || len(items[0].Files) != 2 {
		t.Fatalf("kept with the message: %+v, %v", items[0], err)
	}
	if data, ok := ReadImage(s.ImageDir, v.ID+"/"+picture.ID); !ok || len(data) == 0 {
		t.Error("the picture is not served")
	}
	if _, ok := ReadImage(s.ImageDir, v.ID+"/"+log.ID); ok {
		t.Error("what is not a picture is served")
	}

	if err := s.Delete(v.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.ImageDir, v.ID)); !os.IsNotExist(err) {
		t.Errorf("the copies stayed: %v", err)
	}
}
