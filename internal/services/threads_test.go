package services

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"luna/internal/core"
)

func TestCreateThreadsRunsIndependentTasksAndReportsOnce(t *testing.T) {
	f := newFixture(t, "true")
	plugins := NewPlugins(f.sessions.store, filepath.Join(f.data, "plugins"), false)
	f.sessions.Plugins = plugins
	if err := plugins.SetEnabled(BuiltinWorktreePluginID, true); err != nil {
		t.Fatal(err)
	}
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	main, err := f.sessions.Create(p.ID, core.AgentClaudeACP, "principal", false, true)
	if err != nil {
		t.Fatal(err)
	}
	if hook := f.sessions.worktreePromptHook(main); !strings.Contains(hook, "só se o usuário pedir") {
		t.Fatalf("hook = %q", hook)
	}
	out, err := f.sessions.CreateThreads(main.ID, []ThreadTask{
		{Type: "feat", Slug: "login", Title: "Login", Description: "faz o login"},
		{Type: "docs", Slug: "guia", Title: "Guia", Description: "documenta"},
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Log(out)
	tasks, err := f.sessions.threadTasks(main.ID)
	if err != nil || len(tasks) != 2 {
		t.Fatalf("tasks = %+v %v", tasks, err)
	}
	for i, branch := range []string{"feat/login", "docs/guia"} {
		thread, err := f.sessions.store.Session(tasks[i].Session)
		if err != nil || thread.Branch != branch || thread.ParentID != main.ID {
			t.Fatalf("thread = %+v %v", thread, err)
		}
		if _, err := f.sessions.CreateThreads(thread.ID, tasks[:1]); err == nil {
			t.Fatal("a thread opened threads")
		}
		f.until(t, thread.ID, core.StatusIdle)
	}
	waitFor(t, func() bool { return strings.Contains(f.history(t, main.ID), "Tarefas finalizadas") })
	if h := f.history(t, main.ID); strings.Count(h, "(sem alterações)") != 2 {
		t.Fatal(h)
	}
}

func waitFor(t *testing.T, done func() bool) {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); !done(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("timed out")
		}
	}
}
