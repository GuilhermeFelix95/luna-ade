package services

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/git"
	"luna/internal/store/sqlite"
)

// Past these a folder is not copied, and its sessions cannot undo.
const (
	snapshotFiles = 20_000
	snapshotBytes = 500 << 20
)

// Sessions manages sessions: one folder and process each.
type Sessions struct {
	store     *sqlite.Store
	agents    Agents
	sink      Sink
	worktrees string
	backups   string     // copies of rejected files
	snapshots string     // shadow repositories of folder sessions
	scratches string     // folders of sessions with no project
	sending   sync.Mutex // one push or pull request at a time

	// ops serializes start, stop, delete, accept, reject and commit per session.
	// Output forwarders never take it, so it can be held while waiting for one to finish.
	opsMu sync.Mutex
	ops   map[string]*sync.Mutex
	mu    sync.Mutex // guards liv and chats
	liv   map[string]*live
	chats map[string]*chat

	probeMu sync.Mutex
	probing map[string]*sync.Mutex // one probe at a time per agent

	catalog sync.Mutex // guards the three maps below
	probed  map[string]probed
	asked   map[string]bool // asked, or being asked, in this run
	fresh   map[string]bool // answered in this run

	ctx        context.Context // ends at Shutdown
	cancel     context.CancelFunc
	background sync.WaitGroup
	// OnCatalog, if set, is called when an agent's lists changed.
	OnCatalog func(agentID string)
	// OnNotice, if set, is told when a session needs the user. It may be called
	// with locks held, so it must not block.
	OnNotice func(Notice)
	// OnPrep, if set, is told how the preparation of a copy goes.
	OnPrep func(PrepRun)
	// OnWorktreeChange, if set, is called when files or git refs change in a visible session's worktree.
	OnWorktreeChange func(sessionID string)
	preps            map[string]*preparing
	prepRuns         map[string]PrepRun
	spares           map[string]*spare
	// How long an idle agent is kept, when it can resume and when it cannot.
	spareRest, longRest time.Duration
	// PluginDir is where @luna-plugin tells the agent to write.
	PluginDir string
	// Plugins provides prompt hooks, plugin-declared tools and external drivers.
	Plugins *Plugins
	// ImageDir keeps the pictures the agents send; empty: they are dropped.
	ImageDir string
	// Home is where the CLIs keep their data; "": terminals do not resume.
	Home string
	// Browser gives @luna-browser its browser; nil: the command does nothing.
	Browser   *Browser
	questions *questionServer

	visibleMu  sync.RWMutex
	visibleSet bool
	visible    map[string]bool
	watcher    *worktreeWatcher
}

// SetVisible records which sessions are currently visible in the UI.
// Non-visible sessions skip streaming text deltas and rely on status events
// plus HistoryPage when reopened. Visible sessions also have their worktrees
// watched via fsnotify when available.
func (s *Sessions) SetVisible(ids []string) {
	next := make(map[string]bool, len(ids))
	for _, id := range ids {
		if id != "" {
			next[id] = true
		}
	}
	s.visibleMu.Lock()
	s.visibleSet = true
	s.visible = next
	if s.watcher == nil && s.OnWorktreeChange != nil {
		s.watcher = newWorktreeWatcher(s.OnWorktreeChange)
	}
	w := s.watcher
	s.visibleMu.Unlock()

	if w != nil {
		targets := make(map[string]string, len(next))
		for id := range next {
			if v, err := s.store.Session(id); err == nil && isDir(v.Worktree) {
				targets[id] = v.Worktree
			}
		}
		go w.sync(targets)
	}
}

// WatchingWorktree reports whether fsnotify is actively watching the session's
// worktree (so the UI does not need aggressive git polling).
func (s *Sessions) WatchingWorktree(id string) bool {
	s.visibleMu.RLock()
	w := s.watcher
	s.visibleMu.RUnlock()
	return w.watching(id)
}

func (s *Sessions) isVisible(id string) bool {
	s.visibleMu.RLock()
	defer s.visibleMu.RUnlock()
	if !s.visibleSet {
		return true
	}
	return s.visible[id]
}

// Agents are the processes a session can run.
type Agents struct {
	CLIs  map[string]drivers.Driver    // terminals, by agent id
	Shell drivers.Driver               // terminal of a conversation session
	Chats map[string]drivers.Converser // conversation, by agent id
}

// NewSessions returns the session use cases. Worktrees are created under
// worktrees. No process survives a restart, so all sessions become exited.
func NewSessions(store *sqlite.Store, agents Agents, sink Sink, worktrees string) (*Sessions, error) {
	if err := os.MkdirAll(worktrees, 0o700); err != nil {
		return nil, err
	}
	if err := store.ExitAll(); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Sessions{ctx: ctx, cancel: cancel, store: store, agents: agents, sink: sink, worktrees: worktrees,
		backups:   filepath.Join(filepath.Dir(worktrees), "backups"),
		snapshots: filepath.Join(filepath.Dir(worktrees), "snapshots"),
		scratches: filepath.Join(filepath.Dir(worktrees), "scratch"),
		ops:       map[string]*sync.Mutex{},
		liv:       map[string]*live{}, chats: map[string]*chat{},
		preps: map[string]*preparing{}, prepRuns: map[string]PrepRun{},
		spares: map[string]*spare{}, spareRest: restAfter, longRest: restLong,
		probing: map[string]*sync.Mutex{},
		probed:  map[string]probed{}, asked: map[string]bool{}, fresh: map[string]bool{}}, nil
}

// List returns all sessions, archived ones included.
func (s *Sessions) List() ([]core.Session, error) { return s.store.Sessions() }

// Create starts a session in the project's folder, keeping a snapshot to undo
// changes with. With isolate it gets a branch and worktree from the current
// commit instead. With no projectID it gets an empty folder of its own, which
// cannot be isolated.
func (s *Sessions) Create(projectID, agentID, title string, allowAll, isolate bool) (core.Session, error) {
	var p core.Project
	var err error
	if projectID != "" {
		if p, err = s.store.Project(projectID); err != nil {
			return core.Session{}, err
		}
	} else if isolate {
		return core.Session{}, core.ErrNoCommits
	}
	// A conversation waits for its first prompt; a CLI starts when shown.
	status := core.StatusStarting
	switch {
	case s.isChatAgent(agentID):
		status = core.StatusIdle
	case !core.IsTerminal(agentID):
		return core.Session{}, core.ErrAgentNotFound
	}
	id := newID()
	if projectID == "" {
		if p, err = s.newScratch(id); err != nil {
			return core.Session{}, err
		}
	}
	if info, err := os.Stat(p.Path); err != nil || !info.IsDir() {
		return core.Session{}, core.ErrNotADir
	}
	title = strings.TrimSpace(title)
	if title == "" {
		title = "Sessão " + id[:4]
	}
	// A CLI in a terminal follows its own permission settings.
	allowAll = allowAll && s.isChatAgent(agentID)
	v := core.Session{
		ID: id, ProjectID: p.ID, AgentID: agentID, Title: title, Worktree: p.Path,
		Status: status, AllowAll: allowAll, CreatedAt: now(), UpdatedAt: now(),
	}
	if !isolate && projectID != "" && s.Plugins != nil && s.Plugins.Enabled(BuiltinWorktreePluginID) {
		if _, err := isolable(p.Path); err == nil {
			isolate = true
		}
	}
	if isolate {
		err = s.isolate(&v, p)
	} else {
		err = s.snapshot(v)
	}
	if err != nil {
		if p.ID == "" {
			_ = os.RemoveAll(p.Path)
		}
		return core.Session{}, err
	}
	err = s.store.AddSession(v)
	if err == nil && isolate {
		err = s.owePrep(v.ID, p.ID)
	}
	if err != nil {
		_ = s.discard(v, p)
		return core.Session{}, err
	}
	return v, nil
}

// SetParent makes a session in a worktree a thread of a conversation in the
// same project's folder (specs/threads-de-worktree.md).
func (s *Sessions) SetParent(id, parentID string) error {
	v, err := s.store.Session(id)
	if err != nil {
		return err
	}
	parent, err := s.store.Session(parentID)
	if err != nil {
		return err
	}
	if v.Branch == "" || parent.Branch != "" || v.ProjectID != parent.ProjectID {
		return core.ErrNotFound
	}
	return s.store.SetParent(id, parentID)
}

// maxTitle is the longest name a session is renamed to, in characters.
const maxTitle = 80

// Rename changes what a session is called; its branch keeps its name.
func (s *Sessions) Rename(id, title string) error {
	title = strings.TrimSpace(title)
	if title == "" {
		return core.ErrNoMessage
	}
	if r := []rune(title); len(r) > maxTitle {
		title = string(r[:maxTitle])
	}
	return s.store.Rename(id, title)
}

// inferBranchName builds a clean <type>/<slug> branch name from the session
// title so worktrees start with a meaningful branch instead of a generic luna/
// prefix.
func inferBranchName(title, id string) string {
	lower := strings.ToLower(strings.TrimSpace(title))
	kind := "feat"
	switch {
	case strings.Contains(lower, "fix"), strings.Contains(lower, "bug"),
		strings.Contains(lower, "corrig"), strings.Contains(lower, "erro"),
		strings.Contains(lower, "quebr"):
		kind = "fix"
	case strings.Contains(lower, "refactor"), strings.Contains(lower, "refator"):
		kind = "refactor"
	case strings.Contains(lower, "perf"), strings.Contains(lower, "lento"),
		strings.Contains(lower, "otimiz"):
		kind = "perf"
	case strings.Contains(lower, "test"), strings.Contains(lower, "auditor"):
		kind = "chore"
	case strings.Contains(lower, "doc"), strings.Contains(lower, "readme"):
		kind = "docs"
	}
	name := slug(title)
	if len(name) > 36 {
		name = strings.TrimRight(name[:36], "-")
	}
	if name == "" || strings.HasPrefix(name, "sessao") {
		suffix := id
		if len(suffix) > 6 {
			suffix = suffix[:6]
		}
		name = "task-" + suffix
	}
	return kind + "/" + name
}

// isolate gives v a worktree and branch of its own.
func (s *Sessions) isolate(v *core.Session, p core.Project) error {
	base, err := isolable(p.Path)
	if err != nil {
		return err
	}
	v.BaseCommit = base
	v.Branch = inferBranchName(v.Title, v.ID)
	v.Worktree = filepath.Join(s.worktrees, p.ID, v.ID)
	if err := os.MkdirAll(filepath.Dir(v.Worktree), 0o700); err != nil {
		return err
	}
	if err := git.AddWorktree(p.Path, v.Worktree, v.Branch, base); err != nil {
		// If the clean branch name already exists, disambiguate with session ID.
		suffix := v.ID
		if len(suffix) > 4 {
			suffix = suffix[:4]
		}
		v.Branch = v.Branch + "-" + suffix
		return git.AddWorktree(p.Path, v.Worktree, v.Branch, base)
	}
	return nil
}

// isolable returns the commit an isolated copy would start from: the folder
// must be the top of a repository that has one.
func isolable(dir string) (string, error) {
	if root, err := git.Root(dir); err != nil || root != dir {
		return "", core.ErrNoCommits
	}
	return git.Head(dir)
}

// snapshot remembers the folder as it is. A folder too big or too odd to copy
// still gets its session, without undo.
func (s *Sessions) snapshot(v core.Session) error {
	if err := os.MkdirAll(s.snapshots, 0o700); err != nil {
		return err
	}
	if err := git.Snapshot(s.tree(v), snapshotFiles, snapshotBytes); err != nil {
		return os.RemoveAll(s.tree(v).Shadow)
	}
	return nil
}

// tree is what the session's review looks at.
func (s *Sessions) tree(v core.Session) git.Tree {
	if v.Branch != "" {
		return git.Tree{Dir: v.Worktree}
	}
	return git.Tree{Dir: v.Worktree, Shadow: filepath.Join(s.snapshots, v.ID)}
}

// workdir refuses to run anything outside the folder the session was made for,
// so a tampered record cannot make Luna touch other folders.
func (s *Sessions) workdir(v core.Session, p core.Project) error {
	if v.Branch == "" && v.Worktree == p.Path || v.Branch != "" && s.owns(v.Worktree) {
		return nil
	}
	return core.ErrOutsidePath
}

// discard removes what Luna made for the session, the folder of one with no
// project included. A project's own folder is never touched.
func (s *Sessions) discard(v core.Session, p core.Project) error {
	if v.ProjectID == "" {
		own, err := s.scratch(v.ID)
		if err != nil {
			return err
		}
		if err := os.RemoveAll(own.Path); err != nil {
			return err
		}
	}
	if v.Branch == "" {
		return os.RemoveAll(s.tree(v).Shadow)
	}
	// A repository that is gone has nothing left to clean up.
	if _, err := os.Stat(p.Path); err != nil {
		return nil
	}
	if err := git.RemoveWorktree(p.Path, v.Worktree); err != nil {
		return err
	}
	return git.DeleteBranch(p.Path, v.Branch)
}

// Folder is what a new session of a project can do.
type Folder struct {
	CanIsolate bool `json:"canIsolate"`
	CanUndo    bool `json:"canUndo"`
	// NeedsCommit: a repository with no commit yet, which Luna offers to make.
	NeedsCommit bool `json:"needsCommit"`
}

// Inspect tells what a new session of the project can do.
func (s *Sessions) Inspect(projectID string) (Folder, error) {
	p, err := s.store.Project(projectID)
	if err != nil {
		return Folder{}, err
	}
	if err := os.MkdirAll(s.snapshots, 0o700); err != nil {
		return Folder{}, err
	}
	probe, err := os.MkdirTemp(s.snapshots, "probe-")
	if err != nil {
		return Folder{}, err
	}
	defer func() { _ = os.RemoveAll(probe) }()
	_, headErr := isolable(p.Path)
	fits := git.Fits(git.Tree{Dir: p.Path, Shadow: probe}, snapshotFiles, snapshotBytes)
	return Folder{CanIsolate: headErr == nil, CanUndo: fits == nil, NeedsCommit: needsCommit(p.Path)}, nil
}

func (s *Sessions) sessionOpLock(id string) *sync.Mutex {
	s.opsMu.Lock()
	defer s.opsMu.Unlock()
	m := s.ops[id]
	if m == nil {
		m = &sync.Mutex{}
		s.ops[id] = m
	}
	return m
}

// Archive stops the process and hides the session, keeping its files.
func (s *Sessions) Archive(id string) error {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	defer s.closeChat(id)()
	s.StopPrep(id)
	s.stop(id)
	return s.store.Archive(id, now())
}

// Unarchive shows an archived session again.
func (s *Sessions) Unarchive(id string) error { return s.store.Archive(id, 0) }

// Pin pins or unpins a session within its project.
func (s *Sessions) Pin(id string, pinned bool) error {
	if pinned {
		return s.store.Pin(id, now())
	}
	return s.store.Pin(id, 0)
}

// Search matches sessions by title, branch or message content.
func (s *Sessions) Search(query string) ([]core.SessionHit, error) {
	return s.store.SearchSessions(query, 30)
}

// Loss is what deleting a session would destroy.
type Loss struct {
	Uncommitted int `json:"uncommitted"`
	Unpushed    int `json:"unpushed"`
}

// DeletePreview counts what Delete would destroy.
// Git inspection errors are ignored so a broken/missing worktree or branch
// never blocks the user from deleting a session.
func (s *Sessions) DeletePreview(id string) (loss Loss, err error) {
	v, p, err := s.load(id)
	if err != nil {
		return loss, err
	}
	if v.Branch == "" {
		return loss, nil // the files stay where they are
	}
	if _, statErr := os.Stat(v.Worktree); statErr == nil {
		if n, err := git.Uncommitted(v.Worktree); err == nil {
			loss.Uncommitted = n
		}
	}
	if n, err := git.Unpushed(p.Path, v.BaseCommit, v.Branch); err == nil {
		loss.Unpushed = n
	}
	return loss, nil
}

// Delete removes the process, the record and whatever Luna made for the session.
func (s *Sessions) Delete(id string) error {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	v, p, err := s.load(id)
	if err != nil {
		return err
	}
	if v.Branch != "" && !s.owns(v.Worktree) {
		return core.ErrOutsidePath
	}
	// Held until the files are gone, so no prompt reopens the agent meanwhile.
	release := s.closeChat(id)
	defer release()
	if err := s.SkipPrep(id); err != nil {
		return err
	}
	s.stop(id)
	if err := s.discard(v, p); err != nil {
		return err
	}
	s.mu.Lock()
	delete(s.liv, id)
	if c := s.chats[id]; c != nil {
		c.mu.Lock()
		if c.rest != nil {
			c.rest.Stop()
		}
		c.mu.Unlock()
		delete(s.chats, id)
	}
	s.mu.Unlock()
	if s.ImageDir != "" {
		if err := os.RemoveAll(filepath.Join(s.ImageDir, v.ID)); err != nil {
			return err
		}
	}
	if err := s.BrowserOff(id); err != nil {
		return err
	}
	return s.store.DeleteSession(id)
}

func (s *Sessions) load(id string) (core.Session, core.Project, error) {
	v, err := s.store.Session(id)
	if err != nil {
		return v, core.Project{}, err
	}
	p, err := s.folderOf(v)
	return v, p, err
}

// owns reports whether path is inside Luna's worktrees folder, following
// symlinks, so a tampered record cannot make Luna touch other folders.
func (s *Sessions) owns(path string) bool {
	root, err := filepath.EvalSymlinks(s.worktrees)
	if err != nil {
		return false
	}
	resolved, err := filepath.EvalSymlinks(path)
	if os.IsNotExist(err) {
		root, resolved, err = s.worktrees, path, nil
	}
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(root, resolved)
	return err == nil && rel != "." && filepath.IsLocal(rel)
}

var unaccent = strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "é", "e", "ê", "e",
	"í", "i", "ó", "o", "ô", "o", "õ", "o", "ú", "u", "ü", "u", "ç", "c")

// slug turns a title into a safe branch name part.
func slug(title string) string {
	var b strings.Builder
	for _, r := range unaccent.Replace(strings.ToLower(title)) {
		switch {
		case r >= 'a' && r <= 'z' || r >= '0' && r <= '9':
			b.WriteRune(r)
		case b.Len() > 0 && !strings.HasSuffix(b.String(), "-"):
			b.WriteByte('-')
		}
		if b.Len() >= 40 {
			break
		}
	}
	if out := strings.Trim(b.String(), "-"); out != "" {
		return out
	}
	return "sessao"
}
