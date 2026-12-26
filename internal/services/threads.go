package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"luna/internal/core"
	"luna/internal/git"
)

// The threads of a conversation: one worktree session per task of a request
// (specs/threads-de-worktree.md).

const (
	maxThreadTasks   = 10
	maxThreadsAtOnce = 3
	threadsSetting   = "threads:" // + the conversation's session id

	taskQueued    = "queued"
	taskRunning   = "running"
	taskDone      = "done"
	taskFailed    = "failed"
	taskUnchanged = "unchanged" // ended without changing anything
	taskMerged    = "merged"
)

// ThreadTask is one task the conversation hands to a thread of its own.
type ThreadTask struct {
	Type        string `json:"type"`
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Description string `json:"description"`

	Session string `json:"session,omitempty"`
	State   string `json:"state,omitempty"`
}

// splits reports whether v is a conversation that may open threads: a thread
// opens none.
func (s *Sessions) splits(v core.Session) bool {
	if v.ProjectID == "" || v.ParentID != "" || !s.isChatAgent(v.AgentID) {
		return false
	}
	p, err := s.store.Project(v.ProjectID)
	if err != nil {
		return false
	}
	_, err = isolable(p.Path)
	return err == nil
}

func (s *Sessions) threadTasks(parentID string) (tasks []ThreadTask, err error) {
	raw, err := s.store.Setting(threadsSetting + parentID)
	if err != nil || raw == "" {
		return nil, err
	}
	return tasks, json.Unmarshal([]byte(raw), &tasks)
}

func (s *Sessions) keepThreadTasks(parentID string, tasks []ThreadTask) error {
	raw, err := json.Marshal(tasks)
	if err != nil {
		return err
	}
	return s.store.SetSetting(threadsSetting+parentID, string(raw))
}

// CreateThreads queues the tasks and starts those that can start now.
func (s *Sessions) CreateThreads(parentID string, added []ThreadTask) (string, error) {
	parent, err := s.store.Session(parentID)
	if err != nil {
		return "", err
	}
	if !s.splits(parent) {
		return "", errors.New("uma thread não cria outras: faça a tarefa você mesmo")
	}
	s.threadsMu.Lock()
	defer s.threadsMu.Unlock()
	tasks, err := s.threadTasks(parentID)
	if err != nil {
		return "", err
	}
	if len(added) == 0 || len(added) > maxThreadTasks {
		return "", fmt.Errorf("envie de 1 a %d tarefas", maxThreadTasks)
	}
	known := map[string]bool{}
	for _, t := range tasks {
		known[t.Slug] = true
	}
	for _, t := range added {
		t.Slug = slug(t.Slug)
		if t.Slug == "" || t.Slug == "sessao" || known[t.Slug] || strings.TrimSpace(t.Description) == "" {
			return "", fmt.Errorf("tarefa %q: slug novo e descrição são obrigatórios", t.Slug)
		}
		known[t.Slug] = true
		t.Session, t.State = "", taskQueued
		tasks = append(tasks, t)
	}
	s.startThreads(parent, tasks)
	if err := s.keepThreadTasks(parentID, tasks); err != nil {
		return "", err
	}
	return threadList(tasks), nil
}

// startThreads starts queued tasks while there is room. s.threadsMu must be held.
func (s *Sessions) startThreads(parent core.Session, tasks []ThreadTask) {
	running := 0
	for i := range tasks {
		t := &tasks[i]
		if t.State == taskRunning {
			// An agent that died or a thread the user deleted frees its place.
			if v, err := s.store.Session(t.Session); err != nil || v.Status == core.StatusExited || v.Status == core.StatusError {
				t.State = taskFailed
			} else {
				running++
			}
		}
	}
	for i := range tasks {
		t := &tasks[i]
		if running >= maxThreadsAtOnce {
			return
		}
		if t.State != taskQueued {
			continue
		}
		if err := s.startThread(parent, t); err != nil {
			t.State = taskFailed
			continue
		}
		running++
	}
}

func (s *Sessions) startThread(parent core.Session, t *ThreadTask) error {
	v, err := s.Create(parent.ProjectID, parent.AgentID, t.Title, parent.AllowAll, true)
	if err != nil {
		return err
	}
	if _, err := s.RenameWorktree(v.ID, t.Type, t.Slug, t.Title); err != nil {
		return err
	}
	if err := s.store.SetParent(v.ID, parent.ID); err != nil {
		return err
	}
	t.Session, t.State = v.ID, taskRunning
	brief := "Sua tarefa, nesta worktree própria (faça só ela):\n" + t.Description
	// Opening an agent takes a while: the conversation's turn must not wait.
	go func() {
		if err := s.Prompt(v.ID, brief); err != nil {
			s.threadEnded(parent.ID, v.ID, true)
		}
	}()
	return nil
}

// threadEnded records the end of a thread's turn and, with nothing left to run,
// tells the user in the conversation. The notice is Luna's: no agent is woken.
func (s *Sessions) threadEnded(parentID, sessionID string, failed bool) {
	state := taskDone
	if v, err := s.store.Session(sessionID); err == nil && unchanged(v) {
		state = taskUnchanged
	}
	if failed {
		state = taskFailed
	}
	if tasks := s.moveThread(parentID, sessionID, taskRunning, state); tasks != nil &&
		!slices.ContainsFunc(tasks, func(t ThreadTask) bool { return t.State == taskRunning }) {
		s.say(parentID, "Tarefas finalizadas:\n\n"+threadList(tasks))
	}
}

// moveThread changes the state of the thread's task and starts what it freed.
// An empty from takes any state. It returns nil when nothing changed.
func (s *Sessions) moveThread(parentID, sessionID, from, to string) []ThreadTask {
	s.threadsMu.Lock()
	defer s.threadsMu.Unlock()
	parent, err := s.store.Session(parentID)
	if err != nil {
		return nil
	}
	tasks, err := s.threadTasks(parentID)
	i := slices.IndexFunc(tasks, func(t ThreadTask) bool { return t.Session == sessionID })
	if err != nil || i < 0 || from != "" && tasks[i].State != from {
		return nil
	}
	tasks[i].State = to
	s.startThreads(parent, tasks)
	if s.keepThreadTasks(parentID, tasks) != nil {
		return nil
	}
	return tasks
}

// say adds a message of Luna's own to a conversation.
func (s *Sessions) say(id, text string) {
	c := s.chat(id)
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.next == 0 { // not opened since Luna started
		items, _, err := s.store.ItemsPage(id, 0, 1)
		if err != nil {
			return
		}
		if len(items) > 0 {
			c.next = items[len(items)-1].Seq + 1
		}
	}
	s.save(id, c.add(core.Item{Type: core.ItemMessage, Text: text}))
}

// unchanged reports a copy with nothing of its own, committed or not.
func unchanged(v core.Session) bool {
	n, err := git.Uncommitted(v.Worktree)
	head, headErr := git.Head(v.Worktree)
	return err == nil && headErr == nil && n == 0 && head == v.BaseCommit
}

func threadList(tasks []ThreadTask) string {
	var b strings.Builder
	for _, t := range tasks {
		state := map[string]string{taskQueued: "na fila", taskRunning: "trabalhando", taskDone: "pronta", taskUnchanged: "sem alterações", taskFailed: "falhou", taskMerged: "mergeada"}[t.State]
		fmt.Fprintf(&b, "- `%s`: %s (%s)\n", t.Slug, t.Title, state)
	}
	return b.String()
}

// threadsHook says when threads may be opened, and how the open ones are.
func (s *Sessions) threadsHook(v core.Session) string {
	out := "\n\n[Hook Worktree — threads: só se o usuário pedir para fazer em paralelo ou dividir em threads, chame `plugin__worktree-por-conversa__create_threads` (servidor MCP `luna-plugins`) uma vez, com tarefas independentes, e diga em poucas linhas o que criou, sem esperar por elas. Sem esse pedido, faça você mesmo; tarefas que dependem uma da outra são sempre suas, em sequência."
	if tasks, err := s.threadTasks(v.ID); err == nil && len(tasks) > 0 {
		out += " Threads desta conversa:\n" + threadList(tasks)
	}
	return out + "]"
}
