package services

import (
	"encoding/base64"
	"io"
	"os"
	"path"
)

// maxIcon is the largest file taken as a project's icon.
const maxIcon = 256 << 10

// Where a project's icon is looked for, best first.
var (
	iconNames = []string{"favicon.svg", "favicon.png", "favicon.ico", "icon.svg", "icon.png", "logo.svg"}
	iconDirs  = []string{".", "public", "static", "assets", "src/assets", "app", "frontend/public"}
	iconTypes = map[string]string{".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon"}
)

// projectIcon returns the folder's icon as a data URI, or "". The UI only shows
// it as an image, which runs no script.
func projectIcon(dir string) string {
	// The root refuses anything that leads out of the folder, links included.
	root, err := os.OpenRoot(dir)
	if err != nil {
		return ""
	}
	defer func() { _ = root.Close() }()
	for _, name := range iconNames {
		for _, sub := range iconDirs {
			file := path.Join(sub, name)
			if data := readIcon(root, file); data != nil {
				return "data:" + iconTypes[path.Ext(file)] + ";base64," + base64.StdEncoding.EncodeToString(data)
			}
		}
	}
	return ""
}

func readIcon(root *os.Root, file string) []byte {
	// Looked at before opening: opening a pipe would wait for a writer.
	info, err := root.Stat(file)
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 || info.Size() > maxIcon {
		return nil
	}
	f, err := root.Open(file)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, maxIcon+1))
	if err != nil || len(data) > maxIcon {
		return nil
	}
	return data
}
