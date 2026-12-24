package services

import (
	"os"
	"path/filepath"
	"strings"
	"sync"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/git"
	"luna/internal/store/sqlite"
)

// Sessions manages sessions: one worktree, branch and process each.
type Sessions struct {
	store     *sqlite.Store
	agents    Agents
	sink      Sink
	worktrees string
	backups   string     // copies of rejected files
	sending   sync.Mutex // one push or pull request at a time

	// ops serializes start, stop and delete. Output forwarders never take it,
	// so it can be held while waiting for one to finish.
	ops   sync.Mutex
	mu    sync.Mutex // guards liv and chats
	liv   map[string]*live
	chats map[string]*chat
}

// Agents are the processes a session can run.
type Agents struct {
	CLI   drivers.Driver               // terminal of a claude-terminal session
	Shell drivers.Driver               // terminal of a conversation session
	Chats map[string]drivers.Converser // conversation, by agent id
	Keys  Keys
}

// Keys holds the user's API key.
type Keys interface {
	Get() (string, error)
	Set(key string) error
	Delete() error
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
	return &Sessions{store: store, agents: agents, sink: sink, worktrees: worktrees,
		backups: filepath.Join(filepath.Dir(worktrees), "backups"),
		liv:     map[string]*live{}, chats: map[string]*chat{}}, nil
}

// List returns all sessions, archived ones included.
func (s *Sessions) List() ([]core.Session, error) { return s.store.Sessions() }

func (s *Sessions) trustedProject(id string) (core.Project, error) {
	p, err := s.store.Project(id)
	if err == nil && p.TrustedAt == 0 {
		err = core.ErrUntrusted
	}
	return p, err
}

// Create makes a branch and worktree from the project's current commit.
func (s *Sessions) Create(projectID, agentID, title string, allowAll bool) (core.Session, error) {
	// Checking out a worktree runs the repository's hooks: trust comes first.
	p, err := s.trustedProject(projectID)
	if err != nil {
		return core.Session{}, err
	}
	// A conversation waits for its first prompt; a CLI starts when shown.
	status := core.StatusStarting
	switch {
	case core.IsConversation(agentID):
		status = core.StatusIdle
	case agentID != core.AgentClaudeTerminal:
		return core.Session{}, core.ErrAgentNotFound
	}
	base, err := git.Head(p.Path)
	if err != nil {
		return core.Session{}, err
	}
	id := newID()
	title = strings.TrimSpace(title)
	if title == "" {
		title = "Sessão " + id[:4]
	}
	v := core.Session{
		ID: id, ProjectID: p.ID, AgentID: agentID, Title: title,
		Branch:     "luna/" + slug(title) + "-" + id[:4],
		BaseCommit: base,
		Worktree:   filepath.Join(s.worktrees, p.ID, id),
		Status:     status,
		AllowAll:   allowAll,
		CreatedAt:  now(), UpdatedAt: now(),
	}
	if err := os.MkdirAll(filepath.Dir(v.Worktree), 0o700); err != nil {
		return core.Session{}, err
	}
	if err := git.AddWorktree(p.Path, v.Worktree, v.Branch, base); err != nil {
		return core.Session{}, err
	}
	if err := s.store.AddSession(v); err != nil {
		_ = git.RemoveWorktree(p.Path, v.Worktree)
		_ = git.DeleteBranch(p.Path, v.Branch)
		return core.Session{}, err
	}
	return v, nil
}

// Archive stops the process and hides the session, keeping its files.
func (s *Sessions) Archive(id string) error {
	s.ops.Lock()
	defer s.ops.Unlock()
	defer s.closeChat(id)()
	s.stop(id)
	return s.store.Archive(id, now())
}

// Unarchive shows an archived session again.
func (s *Sessions) Unarchive(id string) error { return s.store.Archive(id, 0) }

// Loss is what deleting a session would destroy.
type Loss struct {
	Uncommitted int `json:"uncommitted"`
	Unpushed    int `json:"unpushed"`
}

// DeletePreview counts what Delete would destroy.
func (s *Sessions) DeletePreview(id string) (loss Loss, err error) {
	v, p, err := s.load(id)
	if err != nil {
		return loss, err
	}
	if _, statErr := os.Stat(v.Worktree); statErr == nil {
		if loss.Uncommitted, err = git.Uncommitted(v.Worktree); err != nil {
			return loss, err
		}
	}
	loss.Unpushed, err = git.Unpushed(p.Path, v.BaseCommit, v.Branch)
	return loss, err
}

// Delete removes the process, worktree, branch and record.
func (s *Sessions) Delete(id string) error {
	s.ops.Lock()
	defer s.ops.Unlock()
	v, p, err := s.load(id)
	if err != nil {
		return err
	}
	if !s.owns(v.Worktree) {
		return core.ErrOutsidePath
	}
	// Held until the files are gone, so no prompt reopens the agent meanwhile.
	defer s.closeChat(id)()
	s.stop(id)
	// A repository that is gone has nothing left to clean up but the record.
	if _, statErr := os.Stat(p.Path); statErr == nil {
		if err := git.RemoveWorktree(p.Path, v.Worktree); err != nil {
			return err
		}
		if err := git.DeleteBranch(p.Path, v.Branch); err != nil {
			return err
		}
	}
	s.mu.Lock()
	delete(s.liv, id)
	s.mu.Unlock()
	return s.store.DeleteSession(id)
}

func (s *Sessions) load(id string) (core.Session, core.Project, error) {
	v, err := s.store.Session(id)
	if err != nil {
		return v, core.Project{}, err
	}
	p, err := s.store.Project(v.ProjectID)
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
