package native

import (
	"context"
	"luna/internal/drivers"
	"os"
	"path/filepath"
	"testing"
)

func TestTextAttachmentIsAvailableToModel(t *testing.T) {
	p := filepath.Join(t.TempDir(), "example.txt")
	if err := os.WriteFile(p, []byte("hello"), 0600); err != nil {
		t.Fatal(err)
	}
	images, text, err := attachments(context.Background(), []drivers.File{{Mark: "arq1", Name: "example.txt", Path: p}})
	if err != nil || len(images) != 0 || text != "\n\nConteúdo do anexo [arq1] (example.txt):\nhello" {
		t.Fatalf("images=%v text=%q err=%v", images, text, err)
	}
}
