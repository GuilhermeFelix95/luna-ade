package services

import (
	"encoding/base64"
	"io"
	"os"
	"path"
	"sync"
	"time"
)

type cachedIcon struct {
	dataURI string
	dirMod  time.Time
	at      time.Time
}

var (
	iconCacheMu sync.Mutex
	iconCache   = map[string]cachedIcon{}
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
	dirInfo, statErr := os.Stat(dir)
	if statErr != nil || !dirInfo.IsDir() {
		return ""
	}
	dirMod := dirInfo.ModTime()
	iconCacheMu.Lock()
	if c, ok := iconCache[dir]; ok && c.dirMod.Equal(dirMod) && time.Since(c.at) < time.Minute {
		iconCacheMu.Unlock()
		return c.dataURI
	}
	iconCacheMu.Unlock()

	uri := ""
	// The root refuses anything that leads out of the folder, links included.
	if root, err := os.OpenRoot(dir); err == nil {
		defer func() { _ = root.Close() }()
	search:
		for _, name := range iconNames {
			for _, sub := range iconDirs {
				file := path.Join(sub, name)
				if data := readIcon(root, file); data != nil {
					uri = "data:" + iconTypes[path.Ext(file)] + ";base64," + base64.StdEncoding.EncodeToString(data)
					break search
				}
			}
		}
	}
	iconCacheMu.Lock()
	iconCache[dir] = cachedIcon{dataURI: uri, dirMod: dirMod, at: time.Now()}
	iconCacheMu.Unlock()
	return uri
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
