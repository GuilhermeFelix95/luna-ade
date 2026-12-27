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
	npmRegistry      = "https://registry.npmjs.org"
	checkTimeout     = 5 * time.Second
	updateTimeout    = 5 * time.Minute
	autoUpdateKey    = "cli_auto_update"
	autoUpdateOffVal = "off"
)

type updateKind int

const (
	updateSelf updateKind = iota // runs `<program> <args...>`
	updateNPM                    // runs `npm install -g --prefix <prefix> <extraArgs...> <pkg>@latest`
)

type updateSpec struct {
	program   string
	name      string
	pkg       string
	agent     string
	kind      updateKind
	args      []string
	manualCmd string
}

// updatable are the CLIs and ACP adapters with a user-space updater that needs no root.
// Antigravity (agy) updates through its own desktop package, while Paths.Find ensures
// Luna always selects the newest installed binary.
var updatable = []updateSpec{
	{
		program:   ProgramClaude,
		name:      "Claude Code",
		pkg:       "@anthropic-ai/claude-code",
		agent:     core.AgentClaudeACP,
		kind:      updateSelf,
		args:      []string{"update"},
		manualCmd: "claude update",
	},
	{
		program:   ProgramAdapter,
		name:      "Claude ACP",
		pkg:       "@agentclientprotocol/claude-agent-acp",
		agent:     core.AgentClaudeACP,
		kind:      updateNPM,
		manualCmd: "npm install -g --force --prefix \"$HOME/.local\" @agentclientprotocol/claude-agent-acp",
	},
	{
		program:   ProgramCodex,
		name:      "Codex",
		pkg:       "@openai/codex",
		agent:     core.AgentCodex,
		kind:      updateSelf,
		args:      []string{"update"},
		manualCmd: "codex update",
	},
	{
		program:   ProgramCodexAdapter,
		name:      "Codex ACP",
		pkg:       "@agentclientprotocol/codex-acp",
		agent:     core.AgentCodex,
		kind:      updateNPM,
		args:      []string{"--ignore-scripts", "--omit=optional"},
		manualCmd: "npm install -g --force --prefix \"$HOME/.local\" --ignore-scripts --omit=optional @agentclientprotocol/codex-acp",
	},
	{
		program:   ProgramOpenCode,
		name:      "OpenCode",
		pkg:       "opencode-ai",
		agent:     core.AgentOpenCode,
		kind:      updateSelf,
		args:      []string{"upgrade"},
		manualCmd: "opencode upgrade",
	},
}

var version = regexp.MustCompile(`\d+\.\d+\.\d+`)

// Update is a program with a newer version published.
type Update struct {
	Program string `json:"program"`
	Name    string `json:"name"`
	Current string `json:"current"`
	Latest  string `json:"latest"`
	Command string `json:"command"`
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

// AutoUpdate reports whether Luna automatically updates CLIs in the background.
// Defaults to true unless explicitly turned off.
func (u *Updates) AutoUpdate() (bool, error) {
	if u.paths == nil || u.paths.store == nil {
		return true, nil
	}
	v, err := u.paths.store.Setting(autoUpdateKey)
	return v != autoUpdateOffVal, err
}

// SetAutoUpdate persists the user's choice for automatic CLI updates.
func (u *Updates) SetAutoUpdate(on bool) error {
	if u.paths == nil || u.paths.store == nil {
		return nil
	}
	val := "on"
	if !on {
		val = autoUpdateOffVal
	}
	return u.paths.store.SetSetting(autoUpdateKey, val)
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
				found[i] = Update{p.program, p.name, current, latest, p.manualCmd}
			}
		})
	}
	all.Wait()
	return slices.DeleteFunc(found, func(f Update) bool { return f.Program == "" })
}

// Run runs the program's updater and returns the version it left.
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
		cmd, err := buildUpdateCmd(ctx, p, path)
		if err != nil {
			return "", core.ErrUpdateFailed
		}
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

func buildUpdateCmd(ctx context.Context, p updateSpec, path string) (*exec.Cmd, error) {
	if p.kind == updateSelf {
		return exec.CommandContext(ctx, path, p.args...), nil
	}
	npmPath, err := findNPM(path)
	if err != nil {
		return nil, err
	}
	prefix := npmPrefix(path)
	args := []string{"install", "-g", "--force"}
	if prefix != "" {
		args = append(args, "--prefix", prefix)
	}
	args = append(args, p.args...)
	args = append(args, p.pkg+"@latest")
	return exec.CommandContext(ctx, npmPath, args...), nil
}

func findNPM(binPath string) (string, error) {
	sibling := filepath.Join(filepath.Dir(binPath), "npm")
	if info, err := os.Stat(sibling); err == nil && !info.IsDir() {
		return sibling, nil
	}
	if p, err := exec.LookPath("npm"); err == nil {
		return p, nil
	}
	if home, err := os.UserHomeDir(); err == nil {
		for _, dir := range searchDirs(home) {
			cand := filepath.Join(dir, "npm")
			if info, err := os.Stat(cand); err == nil && !info.IsDir() {
				return cand, nil
			}
		}
	}
	return "", core.ErrNotFound
}

func npmPrefix(path string) string {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		if prefix, _, found := strings.Cut(real, "/lib/node_modules/"); found {
			return prefix
		}
	}
	if filepath.Base(filepath.Dir(path)) == "bin" {
		return filepath.Dir(filepath.Dir(path))
	}
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, ".local")
	}
	return ""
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
