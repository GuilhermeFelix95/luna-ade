package services

import (
	"os"

	"luna/internal/core"
)

// Isolate moves a conversation that runs in the project's folder to a copy of
// its own, made from the last commit. It does not come back. What was already
// changed stays in the folder (specs/ui.md, "Cópia isolada dentro da conversa").
func (s *Sessions) Isolate(id string) error {
	op := s.sessionOpLock(id)
	op.Lock()
	defer op.Unlock()
	c := s.chat(id)
	c.open.Lock() // not while the agent is opening or taking a message
	defer c.open.Unlock()
	v, p, err := s.load(id)
	switch {
	case err != nil:
		return err
	case !core.IsConversation(v.AgentID):
		return core.ErrAgentNotFound
	case v.Branch != "":
		return nil
	case v.ProjectID == "":
		return core.ErrNoCommits
	}
	c.mu.Lock()
	busy := c.busy
	c.mu.Unlock()
	if busy {
		return core.ErrBusy
	}
	folder := s.tree(v)
	if err := s.isolate(&v, p); err != nil {
		return err
	}
	if err := s.store.SetCopy(id, v.Branch, v.BaseCommit, v.Worktree); err != nil {
		_ = s.discard(v, p)
		return err
	}
	if err := s.owePrep(id, p.ID); err != nil {
		return err
	}
	// The terminal of the session was in the folder: the next one opens in the copy.
	s.stop(id)
	s.mu.Lock()
	delete(s.liv, id)
	s.mu.Unlock()
	// The folder's snapshot has nothing left to undo; keeping it is harmless.
	_ = os.RemoveAll(folder.Shadow)
	// The agent conversation belongs to the folder: a new one gets the history.
	return s.forget(id, c)
}
