package services

import (
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"luna/internal/core"
	"luna/internal/drivers"
)

// Match links as a whole so an external URL never becomes a local suffix.
var pictureRef = regexp.MustCompile("(?i)(?:\\]\\(([^)\\r\\n]+)|`([^`\\r\\n]+)|(?:^|[[:space:]])([^[:space:]`()]+?))\\.(png|jpe?g|gif|webp)\\b")

func (s *Sessions) capturePictures(id string, item *core.Item) {
	if s.ImageDir == "" {
		return
	}
	refs := pictureRef.FindAllStringSubmatch(item.Text, 32)
	if len(refs) == 0 {
		return
	}
	v, err := s.store.Session(id)
	if err != nil {
		return
	}
	home := os.Getenv("CODEX_HOME")
	if home == "" {
		if dir, e := os.UserHomeDir(); e == nil {
			home = filepath.Join(dir, ".codex")
		}
	}
	var pictures []drivers.Image
	seen := map[string]bool{}
	for _, ref := range refs {
		path, err := url.PathUnescape(ref[1] + ref[2] + ref[3] + "." + ref[4])
		if err != nil || strings.Contains(path, ":") || seen[path] {
			continue
		}
		seen[path] = true
		if img, ok := localPicture(path, v.Worktree, filepath.Join(home, "generated_images")); ok {
			pictures = append(pictures, img)
			if len(pictures) == 4 {
				break
			}
		}
	}
	if len(pictures) > 0 {
		item.Images = s.keepImages(id, item.Seq, pictures)
	}
}

func localPicture(path, project, codex string) (drivers.Image, bool) {
	const limit = 10 << 20
	for _, dir := range []string{project, codex} {
		if !filepath.IsAbs(dir) {
			continue
		}
		name := path
		if filepath.IsAbs(path) {
			name, _ = filepath.Rel(dir, path)
		} else if dir != project {
			continue
		}
		if !filepath.IsLocal(name) {
			continue
		}
		root, err := os.OpenRoot(dir)
		if err != nil {
			continue
		}
		defer root.Close()
		info, err := root.Stat(name)
		if err != nil || !info.Mode().IsRegular() || info.Size() > limit {
			continue
		}
		f, err := root.Open(name)
		if err != nil {
			continue
		}
		defer f.Close()
		data, err := io.ReadAll(io.LimitReader(f, limit+1))
		if err == nil && len(data) <= limit && isImage(data) {
			return drivers.Image{Mime: http.DetectContentType(data), Data: data}, true
		}
	}
	return drivers.Image{}, false
}
