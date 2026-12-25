package services

import (
	"slices"
	"strings"

	"luna/internal/core"
	"luna/internal/git"
)

// Publication is what can be committed and sent from a session.
type Publication struct {
	Branch      string   `json:"branch"`
	Head        string   `json:"head"`
	Remote      string   `json:"remote"` // empty when there is none
	URL         string   `json:"url"`
	Committable int      `json:"committable"`
	Outgoing    []string `json:"outgoing"`   // commits a push would send
	Unreviewed  []string `json:"unreviewed"` // committed files nobody accepted
	PRBlocked   string   `json:"prBlocked"`  // error code, empty when a PR can be opened
}

// committable lists what the user decided on and no commit holds yet.
func (s *Sessions) committable(v core.Session) (files []string, accepted, dirty map[string]bool, err error) {
	if accepted, err = s.accepted(v); err != nil {
		return
	}
	if dirty, err = git.Dirty(v.Worktree); err != nil {
		return
	}
	for file, ok := range accepted {
		if ok && dirty[file] {
			files = append(files, file)
		}
	}
	slices.Sort(files)
	return
}

// Publication describes the session's branch.
func (s *Sessions) Publication(id string) (Publication, error) {
	var p Publication
	v, err := s.publishable(id)
	if err != nil {
		return p, err
	}
	p.Branch = v.Branch
	if p.Head, err = git.Tip(v.Worktree, v.Branch); err != nil {
		return p, core.ErrWrongBranch
	}
	files, accepted, dirty, err := s.committable(v)
	if err != nil {
		return p, err
	}
	p.Committable = len(files)
	if p.Outgoing, err = git.Outgoing(v.Worktree, v.BaseCommit, p.Head); err != nil {
		return p, err
	}
	committed, err := git.Committed(v.Worktree, v.BaseCommit, p.Head)
	if err != nil {
		return p, err
	}
	for _, file := range committed {
		if !accepted[file] || dirty[file] {
			p.Unreviewed = append(p.Unreviewed, file)
		}
	}
	if p.Remote, err = git.Remote(v.Worktree); err != nil {
		p.PRBlocked = core.ErrNoRemote.Error()
		return p, nil
	}
	if p.URL, err = git.PushURL(v.Worktree, p.Remote); err != nil {
		return p, err
	}
	if p.Head == v.BaseCommit || !git.OnRemote(v.Worktree, p.Remote, v.Branch, p.Head) {
		p.PRBlocked = core.ErrNotPushed.Error()
	} else if _, ok := git.GitHubCLI(); !ok {
		p.PRBlocked = core.ErrNoGitHubCLI.Error()
	}
	return p, nil
}

// Commit commits the accepted files.
func (s *Sessions) Commit(id, message string) error {
	if message = strings.TrimSpace(message); message == "" {
		return core.ErrNoMessage
	}
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	v, err := s.publishable(id)
	if err != nil {
		return err
	}
	if git.Branch(v.Worktree) != v.Branch {
		return core.ErrWrongBranch
	}
	files, _, _, err := s.committable(v)
	switch {
	case err != nil:
		return err
	case len(files) == 0:
		return core.ErrNoneToCommit
	}
	return git.Commit(v.Worktree, message, files)
}

const pushedSetting = "pushed:"

// Push sends the branch, only if it and the remote are what the user confirmed.
func (s *Sessions) Push(id, head, url string) error {
	s.sending.Lock()
	defer s.sending.Unlock()
	v, err := s.publishable(id)
	if err != nil {
		return err
	}
	now, err := s.Publication(id)
	switch {
	case err != nil:
		return err
	case now.Remote == "":
		return core.ErrNoRemote
	case now.Head != head || now.URL != url:
		return core.ErrRepoChanged
	}
	if err := git.Push(v.Worktree, now.Remote, head, v.Branch); err != nil {
		return err
	}
	return s.store.SetSetting(pushedSetting+id, head)
}

// CreatePR opens a pull request for the pushed branch and returns its URL.
func (s *Sessions) CreatePR(id, title, body string) (string, error) {
	if title = strings.TrimSpace(title); title == "" {
		return "", core.ErrNoMessage
	}
	s.sending.Lock()
	defer s.sending.Unlock()
	v, err := s.publishable(id)
	if err != nil {
		return "", err
	}
	now, err := s.Publication(id)
	switch {
	case err != nil:
		return "", err
	case now.PRBlocked == core.ErrNoRemote.Error():
		return "", core.ErrNoRemote
	case now.PRBlocked == core.ErrNotPushed.Error():
		return "", core.ErrNotPushed
	}
	gh, ok := git.GitHubCLI()
	if !ok {
		return "", core.ErrNoGitHubCLI
	}
	return git.CreatePR(gh, v.Worktree, v.Branch, title, body)
}
