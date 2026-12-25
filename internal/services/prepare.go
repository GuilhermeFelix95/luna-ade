package services

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"luna/internal/core"
	"luna/internal/git"
	"luna/internal/proctree"
)

// Preparing a new copy: the files git does not carry over, and the command that
// installs what the project needs. The user sets it in Luna, per project, never
// in the repository: a clone must not make Luna run anything (specs/ui.md,
// "Preparar a worktree").

const (
	prepConfig = "prep:"     // by project
	prepDue    = "prep_due:" // by session: its copy was not prepared yet

	prepOutput = 32 << 10
	maxListed  = 100
)

// States of a preparation.
const (
	PrepRunning = "run"
	PrepFailed  = "failed"
	PrepDone    = "done"
)

// Prep is what a project's new copies get.
type Prep struct {
	Files   []string `json:"files"`
	Command string   `json:"command"`
}

func (p Prep) empty() bool { return len(p.Files) == 0 && p.Command == "" }

// Candidate is a file of the project folder that may be copied.
type Candidate struct {
	Path    string `json:"path"`
	Ignored bool   `json:"ignored"`
}

// PrepSetup is what the dialog shows.
type PrepSetup struct {
	Prep
	Candidates []Candidate `json:"candidates"`
	// Suggestion comes from the project's lock file; Lock names it.
	Suggestion string `json:"suggestion"`
	Lock       string `json:"lock"`
}

// PrepRun is one preparation, as it goes.
type PrepRun struct {
	SessionID string   `json:"sessionId"`
	State     string   `json:"state"`
	Copied    []string `json:"copied"`
	Skipped   []string `json:"skipped"` // missing, or not a file of the project
	Command   string   `json:"command"`
	Output    string   `json:"output"`
	Code      int      `json:"code"`
	Seconds   int      `json:"seconds"`
}

type preparing struct {
	cancel context.CancelFunc
	done   chan struct{}
}

var locks = []struct{ file, command string }{
	{"pnpm-lock.yaml", "pnpm install"}, {"bun.lock", "bun install"}, {"bun.lockb", "bun install"},
	{"yarn.lock", "yarn install"}, {"package-lock.json", "npm ci"}, {"go.mod", "go mod download"},
	{"Cargo.lock", "cargo fetch"}, {"composer.lock", "composer install"}, {"Gemfile.lock", "bundle install"},
}

func (s *Sessions) prepFor(projectID string) (p Prep, err error) {
	value, err := s.store.Setting(prepConfig + projectID)
	if err != nil || value == "" {
		return p, err
	}
	return p, json.Unmarshal([]byte(value), &p)
}

// PrepSetup returns the project's preparation and what it could include.
func (s *Sessions) PrepSetup(projectID string) (PrepSetup, error) {
	p, err := s.store.Project(projectID)
	if err != nil {
		return PrepSetup{}, err
	}
	setup := PrepSetup{}
	if setup.Prep, err = s.prepFor(projectID); err != nil {
		return setup, err
	}
	names, err := git.IgnoredFiles(p.Path)
	if err != nil {
		return setup, err
	}
	names = names[:min(len(names), maxListed)]
	for _, name := range setup.Files {
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	ignored, err := git.Ignored(p.Path, names)
	if err != nil {
		return setup, err
	}
	for _, name := range names {
		setup.Candidates = append(setup.Candidates, Candidate{name, ignored[name]})
	}
	for _, l := range locks {
		if _, err := os.Stat(filepath.Join(p.Path, l.file)); err == nil {
			setup.Suggestion, setup.Lock = l.command, l.file
			break
		}
	}
	return setup, nil
}

// SetPrep saves the project's preparation.
func (s *Sessions) SetPrep(projectID string, files []string, command string) error {
	if _, err := s.store.Project(projectID); err != nil {
		return err
	}
	p := Prep{Command: strings.TrimSpace(command)}
	// Only a program and its arguments: there is no shell to read the rest.
	if strings.ContainsAny(p.Command, "&|;<>`\"'\n\r") || strings.Contains(p.Command, "$(") {
		return core.ErrBadCommand
	}
	for _, f := range files {
		f = strings.TrimSpace(f)
		if f == "" {
			continue
		}
		f = path.Clean(f)
		if !filepath.IsLocal(f) || f == "." || f == ".git" || strings.HasPrefix(f, ".git/") {
			return core.ErrOutsidePath
		}
		if !slices.Contains(p.Files, f) {
			p.Files = append(p.Files, f)
		}
	}
	value := ""
	if !p.empty() {
		data, err := json.Marshal(p)
		if err != nil {
			return err
		}
		value = string(data)
	}
	return s.store.SetSetting(prepConfig+projectID, value)
}

// owePrep marks a session whose new copy has a preparation to run.
func (s *Sessions) owePrep(sessionID, projectID string) error {
	p, err := s.prepFor(projectID)
	if err != nil || p.empty() {
		return err
	}
	return s.store.SetSetting(prepDue+sessionID, "1")
}

// SkipPrep lets the session start with its copy as it is.
func (s *Sessions) SkipPrep(sessionID string) error {
	s.StopPrep(sessionID)
	s.setPrep(PrepRun{SessionID: sessionID})
	return s.store.SetSetting(prepDue+sessionID, "")
}

// StopPrep ends a running preparation and waits for its processes.
func (s *Sessions) StopPrep(sessionID string) {
	s.mu.Lock()
	running := s.preps[sessionID]
	s.mu.Unlock()
	if running != nil {
		running.cancel()
		<-running.done
	}
}

// PrepState returns the preparation running or failed; its state is "" if none.
func (s *Sessions) PrepState(sessionID string) PrepRun {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.prepRuns[sessionID]
}

func (s *Sessions) setPrep(run PrepRun) {
	s.mu.Lock()
	if run.State == PrepRunning || run.State == PrepFailed {
		s.prepRuns[run.SessionID] = run
	} else {
		delete(s.prepRuns, run.SessionID)
	}
	s.mu.Unlock()
	if s.OnPrep != nil {
		s.OnPrep(run)
	}
}

// prepare runs what the session's copy is still owed. It must not be called
// with s.ops held: an install takes as long as it takes.
func (s *Sessions) prepare(parent context.Context, v core.Session) (*PrepRun, error) {
	due, err := s.store.Setting(prepDue + v.ID)
	if err != nil || due == "" || v.Branch == "" {
		return nil, err
	}
	p, err := s.store.Project(v.ProjectID)
	if err != nil {
		return nil, err
	}
	if !s.owns(v.Worktree) {
		return nil, core.ErrOutsidePath
	}
	config, err := s.prepFor(p.ID)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	defer context.AfterFunc(s.ctx, cancel)()
	mine := &preparing{cancel, make(chan struct{})}
	s.mu.Lock()
	other := s.preps[v.ID]
	if other == nil {
		s.preps[v.ID] = mine
	}
	s.mu.Unlock()
	if other != nil { // the same session asked twice: wait, then look again
		select {
		case <-other.done:
			return s.prepare(parent, v)
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	defer func() {
		s.mu.Lock()
		delete(s.preps, v.ID)
		s.mu.Unlock()
		close(mine.done)
	}()

	started := time.Now()
	run := PrepRun{SessionID: v.ID, State: PrepRunning, Command: config.Command}
	s.setPrep(run)
	err = copyFiles(ctx, p.Path, v.Worktree, config.Files, &run)
	if err == nil && config.Command != "" {
		s.setPrep(run)
		err = s.install(ctx, v.Worktree, &run, started)
	}
	run.Seconds = int(time.Since(started).Seconds())
	if ctx.Err() != nil { // stopped by the user: it stays owed
		s.setPrep(PrepRun{SessionID: v.ID})
		return nil, ctx.Err()
	}
	if err != nil {
		run.State = PrepFailed
		if run.Code == 0 {
			run.Output += err.Error()
		}
		s.setPrep(run)
		return nil, core.ErrPrepFailed
	}
	run.State = PrepDone
	s.setPrep(run)
	return &run, s.store.SetSetting(prepDue+v.ID, "")
}

// copyFiles copies through roots, so no link can take a read or a write outside
// the project or the copy. The content is never looked at.
func copyFiles(ctx context.Context, from, to string, files []string, run *PrepRun) error {
	source, err := os.OpenRoot(from)
	if err != nil {
		return err
	}
	defer source.Close()
	target, err := os.OpenRoot(to)
	if err != nil {
		return err
	}
	defer target.Close()
	for _, name := range files {
		if err := ctx.Err(); err != nil {
			return err
		}
		info, err := source.Stat(name)
		if err != nil || !info.Mode().IsRegular() {
			run.Skipped = append(run.Skipped, name)
			continue
		}
		if err := copyFile(source, target, name, info.Mode().Perm()); err != nil {
			return err
		}
		run.Copied = append(run.Copied, name)
	}
	return nil
}

func copyFile(source, target *os.Root, name string, mode fs.FileMode) error {
	in, err := source.Open(name)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := target.MkdirAll(filepath.Dir(name), 0o755); err != nil {
		return err
	}
	out, err := target.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, mode)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	return errors.Join(err, out.Close())
}

var escapes = regexp.MustCompile(`\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)`)

// lastBytes keeps the end of what a command writes.
type lastBytes struct {
	mu   sync.Mutex
	data []byte
}

func (t *lastBytes) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.data = append(t.data, p...)
	if extra := len(t.data) - prepOutput; extra > 0 {
		t.data = append(t.data[:0], t.data[extra:]...)
	}
	return len(p), nil
}

func (t *lastBytes) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return strings.ToValidUTF8(escapes.ReplaceAllString(string(t.data), ""), "")
}

// install runs the command in the copy, with no shell and no input.
func (s *Sessions) install(ctx context.Context, dir string, run *PrepRun, started time.Time) error {
	args := strings.Fields(run.Command)
	if found, err := exec.LookPath(args[0]); err == nil {
		if err := proctree.SafeArgs(found, args[1:]); err != nil {
			return err
		}
	}
	cmd := exec.CommandContext(ctx, args[0], args[1:]...)
	cmd.Dir = dir
	out := &lastBytes{}
	cmd.Stdout, cmd.Stderr = out, out
	proctree.Contain(cmd)
	// A process left behind holding the output does not hold the session.
	cmd.WaitDelay = 2 * time.Second
	if err := cmd.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case err := <-done:
			run.Output = out.String()
			if errors.Is(err, exec.ErrWaitDelay) && cmd.ProcessState.Success() {
				err = nil
			}
			var exit *exec.ExitError
			if errors.As(err, &exit) {
				run.Code = exit.ExitCode()
			}
			return err
		case <-tick.C:
			run.Output, run.Seconds = out.String(), int(time.Since(started).Seconds())
			s.setPrep(*run)
		}
	}
}

// prepItem is the line a finished preparation leaves in the conversation.
func prepItem(run PrepRun) core.Item {
	var parts []string
	if n := len(run.Copied); n == 1 {
		parts = append(parts, "1 arquivo")
	} else if n > 1 {
		parts = append(parts, strconv.Itoa(n)+" arquivos")
	}
	if run.Command != "" {
		parts = append(parts, run.Command)
	}
	var log strings.Builder
	if len(run.Copied) > 0 {
		log.WriteString("Copiados: " + strings.Join(run.Copied, ", ") + "\n")
	}
	if len(run.Skipped) > 0 {
		log.WriteString("Pulados (não encontrados): " + strings.Join(run.Skipped, ", ") + "\n")
	}
	log.WriteString(run.Output)
	return core.Item{Type: core.ItemPrep, Title: strings.Join(append(parts, strconv.Itoa(run.Seconds)+" s"), " · "),
		Output: strings.TrimSpace(log.String())}
}
