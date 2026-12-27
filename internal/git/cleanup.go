package git

import (
	"bytes"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Folders that installing or building writes again.
var rebuilt = []string{
	"node_modules", "bin", "dist", "build", "out", "target", "coverage", "vendor",
	".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".gradle",
	"__pycache__", ".pytest_cache", ".venv", "venv",
}

// disposable says removing the copy at path loses nothing: every change is
// committed, and each ignored file is rebuilt by installing or building, or is
// the same as the one in the project's folder, as the preparation copies it.
// Anything else ignored, such as a local database or an edited .env, keeps it.
func disposable(repo, path string) bool {
	status, err := runRead(path, "status", "--porcelain", "-z", "--ignored=matching", "--untracked-files=all", "--ignore-submodules=none")
	if err != nil {
		return false
	}
	for _, entry := range strings.Split(status, "\x00") {
		if entry == "" {
			continue
		}
		name, ignored := strings.CutPrefix(entry, "!! ")
		if !ignored || !replaceable(repo, path, strings.TrimSuffix(name, "/")) {
			return false
		}
	}
	return true
}

func replaceable(repo, path, name string) bool {
	if slices.ContainsFunc(strings.Split(name, "/"), func(part string) bool { return slices.Contains(rebuilt, part) }) {
		return true
	}
	mine, theirs := filepath.Join(path, name), filepath.Join(repo, name)
	a, errA := os.Lstat(mine)
	b, errB := os.Stat(theirs)
	if errA != nil || errB != nil || !a.Mode().IsRegular() || !b.Mode().IsRegular() || a.Size() != b.Size() {
		return false
	}
	here, errA := os.ReadFile(mine)
	there, errB := os.ReadFile(theirs)
	return errA == nil && errB == nil && bytes.Equal(here, there)
}
