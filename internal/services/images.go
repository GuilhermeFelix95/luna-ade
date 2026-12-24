package services

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"

	"luna/internal/drivers"
)

var imageTypes = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp"}

// imageName is the only shape of a name that is read back: session and file.
var imageName = regexp.MustCompile(`^[A-Za-z0-9-]+/[0-9]+-[0-9]+\.(png|jpg|gif|webp)$`)

// keepImages stores the pictures of one item and returns their names.
func (s *Sessions) keepImages(id string, seq int, images []drivers.Image) []string {
	dir := filepath.Join(s.ImageDir, id)
	if s.ImageDir == "" || os.MkdirAll(dir, 0o700) != nil {
		return nil
	}
	var names []string
	for i, img := range images {
		name := fmt.Sprintf("%d-%d%s", seq, i, imageTypes[img.Mime])
		if err := os.WriteFile(filepath.Join(dir, name), img.Data, 0o600); err == nil {
			names = append(names, id+"/"+name)
		}
	}
	return names
}

// ReadImage returns a picture kept under dir.
func ReadImage(dir, name string) ([]byte, bool) {
	if attachmentName.MatchString(name) {
		return readAttachment(dir, name)
	}
	if !imageName.MatchString(name) {
		return nil, false
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, false
	}
	defer func() { _ = root.Close() }()
	data, err := root.ReadFile(name)
	return data, err == nil
}
