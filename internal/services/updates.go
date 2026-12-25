package services

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"luna/internal/core"
	"luna/internal/proctree"
)

const (
	// npmRegistry is asked for the newest version; only the package name is sent.
	npmRegistry   = "https://registry.npmjs.org"
	checkTimeout  = 5 * time.Second
	updateTimeout = 5 * time.Minute
)

// updatable are the programs with an updater of their own that needs no root,
// and the providers that run them.
var updatable = []struct{ program, name, pkg, agent string }{
	{ProgramClaude, "Claude Code", "@anthropic-ai/claude-code", core.AgentClaudeACP},
	{ProgramCodex, "Codex", "@openai/codex", core.AgentCodex},
}

var version = regexp.MustCompile(`\d+\.\d+\.\d+`)

// Update is a program with a newer version published.
type Update struct {
	Program string `json:"program"`
	Name    string `json:"name"`
	Current string `json:"current"`
	Latest  string `json:"latest"`
}

// Updates looks for new versions and, when the user asks, installs them.
type Updates struct {
	paths    *Paths
	sessions *Sessions
	registry string
	running  sync.Mutex // one updater at a time
}

// NewUpdates checks the npm registry for what paths finds.
func NewUpdates(paths *Paths, sessions *Sessions) *Updates {
	return &Updates{paths: paths, sessions: sessions, registry: npmRegistry}
}

// Check returns what can be updated. What cannot be asked, offline for one, is
// left out.
func (u *Updates) Check() []Update {
	found := make([]Update, len(updatable))
	var all sync.WaitGroup
	for i, p := range updatable {
		all.Go(func() {
			path, err := u.paths.Find(p.program)
			if err != nil {
				return
			}
			current := version.FindString(u.paths.Version(path))
			latest := u.latest(p.pkg)
			if current != "" && newer(latest, current) {
				found[i] = Update{p.program, p.name, current, latest}
			}
		})
	}
	all.Wait()
	return slices.DeleteFunc(found, func(f Update) bool { return f.Program == "" })
}

// Run runs the program's own updater and returns the version it left.
func (u *Updates) Run(program string) (string, error) {
	for _, p := range updatable {
		if p.program != program {
			continue
		}
		path, err := u.paths.Find(program)
		if err != nil {
			return "", err
		}
		u.running.Lock()
		defer u.running.Unlock()
		before := version.FindString(u.paths.Version(path))
		ctx, cancel := context.WithTimeout(context.Background(), updateTimeout)
		defer cancel()
		cmd := exec.CommandContext(ctx, path, "update")
		cmd.Env = updateEnv(path)
		// An updater starts installers: a timeout ends the whole group.
		proctree.Contain(cmd)
		cmd.WaitDelay = time.Second
		if err := cmd.Run(); err != nil {
			return "", core.ErrUpdateFailed
		}
		// The updater may move the program.
		if path, err = u.paths.Find(program); err != nil {
			return "", err
		}
		after := version.FindString(u.paths.Version(path))
		if !newer(after, before) {
			return "", core.ErrUpdateFailed
		}
		u.sessions.Refresh(p.agent)
		return after, nil
	}
	return "", core.ErrNotFound
}

// updateEnv puts the program's folder first in PATH: apps opened from the
// desktop menu do not always have it. An npm install also names its own prefix,
// or the system's npm would write where the user cannot.
func updateEnv(path string) []string {
	newPath := "PATH=" + filepath.Dir(path) + string(os.PathListSeparator) + os.Getenv("PATH")
	raw := os.Environ()
	env := make([]string, 0, len(raw)+2)
	replaced := false
	for _, entry := range raw {
		if k, _, ok := strings.Cut(entry, "="); ok && strings.EqualFold(k, "PATH") {
			if !replaced {
				env = append(env, newPath)
				replaced = true
			}
			continue
		}
		env = append(env, entry)
	}
	if !replaced {
		env = append(env, newPath)
	}
	if real, err := filepath.EvalSymlinks(path); err == nil {
		if prefix, _, found := strings.Cut(real, "/lib/node_modules/"); found {
			env = append(env, "npm_config_prefix="+prefix)
		}
	}
	return env
}

func (u *Updates) latest(pkg string) string {
	ctx, cancel := context.WithTimeout(context.Background(), checkTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.registry+"/"+pkg+"/latest", nil)
	if err != nil {
		return ""
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return ""
	}
	defer func() { _ = res.Body.Close() }()
	var body struct{ Version string }
	if res.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&body) != nil {
		return ""
	}
	// Shown to the user: only a plain release number is taken.
	if version.FindString(body.Version) != body.Version {
		return ""
	}
	return body.Version
}

var digitsRe = regexp.MustCompile(`\d+`)

// newer compares two x.y.z versions; anything else is not newer.
func newer(a, b string) bool {
	parts := func(v string) []int {
		var out []int
		for _, s := range digitsRe.FindAllString(version.FindString(v), -1) {
			n, _ := strconv.Atoi(s)
			out = append(out, n)
		}
		return out
	}
	x, y := parts(a), parts(b)
	return len(x) == 3 && len(y) == 3 && slices.Compare(x, y) > 0
}
