package services

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"

	"luna/internal/git"
)

const (
	maxWatchedDirs   = 4096
	watchDebounce    = 150 * time.Millisecond
)

var skipWatchDirs = map[string]bool{
	".git":         true,
	"node_modules": true,
	"dist":         true,
	"target":       true,
	"vendor":       true,
	".svelte-kit":  true,
	"__pycache__":  true,
}

// worktreeWatcher observes non-ignored directories and git metadata of visible
// sessions' worktrees so the UI refreshes only when files actually change.
type worktreeWatcher struct {
	mu       sync.Mutex
	watcher  *fsnotify.Watcher
	byPath   map[string]map[string]bool // watched dir -> set of sessionIDs
	bySess   map[string][]string        // sessionID -> watched dirs
	degraded map[string]bool            // sessionID -> fell back to polling (watch cap hit)
	timers   map[string]*time.Timer     // sessionID -> debounce timer
	onChange func(sessionID string)
	closed   bool
}

func newWorktreeWatcher(onChange func(sessionID string)) *worktreeWatcher {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		return nil
	}
	ww := &worktreeWatcher{
		watcher:  w,
		byPath:   map[string]map[string]bool{},
		bySess:   map[string][]string{},
		degraded: map[string]bool{},
		timers:   map[string]*time.Timer{},
		onChange: onChange,
	}
	go ww.loop()
	return ww
}

func (ww *worktreeWatcher) close() {
	if ww == nil {
		return
	}
	ww.mu.Lock()
	if ww.closed {
		ww.mu.Unlock()
		return
	}
	ww.closed = true
	for _, t := range ww.timers {
		t.Stop()
	}
	ww.timers = nil
	ww.mu.Unlock()
	_ = ww.watcher.Close()
}

func (ww *worktreeWatcher) watching(sessionID string) bool {
	if ww == nil {
		return false
	}
	ww.mu.Lock()
	defer ww.mu.Unlock()
	return len(ww.bySess[sessionID]) > 0 && !ww.degraded[sessionID]
}

// sync updates the watched sessions to match targets (sessionID -> worktree dir).
func (ww *worktreeWatcher) sync(targets map[string]string) {
	if ww == nil {
		return
	}
	ww.mu.Lock()
	if ww.closed {
		ww.mu.Unlock()
		return
	}
	// Remove sessions no longer visible.
	for sid := range ww.bySess {
		if _, keep := targets[sid]; !keep {
			ww.unwatchLocked(sid)
		}
	}
	// Determine which sessions need to be added.
	toAdd := map[string]string{}
	for sid, dir := range targets {
		if dir != "" && len(ww.bySess[sid]) == 0 && !ww.degraded[sid] {
			toAdd[sid] = dir
		}
	}
	ww.mu.Unlock()

	for sid, dir := range toAdd {
		dirs, degraded := collectWatchDirs(dir)
		ww.mu.Lock()
		if ww.closed {
			ww.mu.Unlock()
			return
		}
		if degraded {
			ww.degraded[sid] = true
			ww.mu.Unlock()
			continue
		}
		var added []string
		for _, d := range dirs {
			if len(ww.byPath) >= maxWatchedDirs && ww.byPath[d] == nil {
				degraded = true
				break
			}
			if ww.byPath[d] == nil {
				if err := ww.watcher.Add(d); err != nil {
					degraded = true
					break
				}
				ww.byPath[d] = map[string]bool{}
			}
			ww.byPath[d][sid] = true
			added = append(added, d)
		}
		if degraded {
			ww.bySess[sid] = added
			ww.unwatchLocked(sid)
			ww.degraded[sid] = true
		} else {
			ww.bySess[sid] = added
		}
		ww.mu.Unlock()
	}
}

func (ww *worktreeWatcher) unwatchLocked(sid string) {
	for _, d := range ww.bySess[sid] {
		if set := ww.byPath[d]; set != nil {
			delete(set, sid)
			if len(set) == 0 {
				delete(ww.byPath, d)
				_ = ww.watcher.Remove(d)
			}
		}
	}
	delete(ww.bySess, sid)
	delete(ww.degraded, sid)
	if t := ww.timers[sid]; t != nil {
		t.Stop()
		delete(ww.timers, sid)
	}
}

func (ww *worktreeWatcher) loop() {
	for {
		select {
		case ev, ok := <-ww.watcher.Events:
			if !ok {
				return
			}
			dir := filepath.Dir(ev.Name)
			ww.mu.Lock()
			if ww.closed {
				ww.mu.Unlock()
				return
			}
			// Dynamically watch newly created subdirectories.
			if ev.Has(fsnotify.Create) {
				if info, err := os.Stat(ev.Name); err == nil && info.IsDir() && !skipWatchDirs[filepath.Base(ev.Name)] {
					if set := ww.byPath[dir]; len(set) > 0 && len(ww.byPath) < maxWatchedDirs {
						if ww.byPath[ev.Name] == nil {
							if err := ww.watcher.Add(ev.Name); err == nil {
								ww.byPath[ev.Name] = map[string]bool{}
								for sid := range set {
									ww.byPath[ev.Name][sid] = true
									ww.bySess[sid] = append(ww.bySess[sid], ev.Name)
								}
							}
						}
					}
				}
			}
			sessions := map[string]bool{}
			for sid := range ww.byPath[dir] {
				sessions[sid] = true
			}
			for sid := range ww.byPath[ev.Name] {
				sessions[sid] = true
			}
			for sid := range sessions {
				ww.scheduleLocked(sid)
			}
			ww.mu.Unlock()
		case _, ok := <-ww.watcher.Errors:
			if !ok {
				return
			}
		}
	}
}

func (ww *worktreeWatcher) scheduleLocked(sid string) {
	if ww.onChange == nil || ww.closed {
		return
	}
	if t := ww.timers[sid]; t != nil {
		t.Reset(watchDebounce)
		return
	}
	ww.timers[sid] = time.AfterFunc(watchDebounce, func() {
		ww.mu.Lock()
		closed := ww.closed
		delete(ww.timers, sid)
		ww.mu.Unlock()
		if !closed && ww.onChange != nil {
			ww.onChange(sid)
		}
	})
}

func collectWatchDirs(worktree string) ([]string, bool) {
	igDirs := map[string]bool{}
	if dirs, _, err := git.IgnoredEntries(worktree); err == nil {
		for _, d := range dirs {
			igDirs[filepath.Clean(d)] = true
		}
	}
	var out []string
	degraded := false
	_ = filepath.WalkDir(worktree, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return nil
		}
		if p != worktree {
			name := d.Name()
			if skipWatchDirs[name] {
				return fs.SkipDir
			}
			if rel, rerr := filepath.Rel(worktree, p); rerr == nil && igDirs[filepath.Clean(rel)] {
				return fs.SkipDir
			}
		}
		if len(out) >= maxWatchedDirs {
			degraded = true
			return fs.SkipAll
		}
		out = append(out, p)
		return nil
	})
	if degraded {
		return nil, true
	}
	// Also watch git metadata (HEAD, index, refs/heads) even if outside worktree.
	if gd, err := git.GitDir(worktree); err == nil && gd != "" {
		out = append(out, gd)
		if refs := filepath.Join(gd, "refs", "heads"); isDir(refs) {
			out = append(out, refs)
		}
		// In linked worktrees, refs/heads lives in commondir.
		if commondirBytes, err := os.ReadFile(filepath.Join(gd, "commondir")); err == nil {
			common := strings.TrimSpace(string(commondirBytes))
			if !filepath.IsAbs(common) {
				common = filepath.Join(gd, common)
			}
			if refs := filepath.Join(common, "refs", "heads"); isDir(refs) {
				out = append(out, refs)
			}
		}
	}
	return out, false
}
