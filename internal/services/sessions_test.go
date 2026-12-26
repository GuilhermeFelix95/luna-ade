package services

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/drivers/acp"
	"luna/internal/drivers/terminal"
	"luna/internal/store/sqlite"
)

type recorder struct {
	returned map[string][]string
	mu       sync.Mutex
	out      map[string]*strings.Builder
	status   map[string]string
	code     map[string]int
	shell    map[string]int
	items    map[string]map[int]core.Item
}

func (r *recorder) Output(id string, _ uint64, data []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.out[id] == nil {
		r.out[id] = &strings.Builder{}
	}
	r.out[id].Write(data)
}

func (r *recorder) Status(id, status string, code int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.status[id], r.code[id] = status, code
}

func (r *recorder) ShellExit(id string, code int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.shell[id] = code
}

func (r *recorder) Context(string, core.ContextUsage) {}
func (r *recorder) Billing(string, core.AgentUsage)   {}

func (r *recorder) Queue(string, []string) {}

func (r *recorder) Returned(id string, messages []core.Message) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.returned == nil {
		r.returned = map[string][]string{}
	}
	for _, m := range messages {
		r.returned[id] = append(r.returned[id], m.Text)
	}
}

func (r *recorder) Item(id string, item core.Item) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.items[id] == nil {
		r.items[id] = map[int]core.Item{}
	}
	r.items[id][item.Seq] = item
}

func (r *recorder) statusOf(id string) string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.status[id]
}

func (r *recorder) text(id string) string {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.out[id] == nil {
		return ""
	}
	return r.out[id].String()
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); !ok(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("timed out waiting for %s", what)
		}
	}
}

func gitIn(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-c", "user.name=t", "-c", "user.email=t@t"}, args...)...)
	cmd.Dir = dir
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v: %s", args, err, out)
	}
	return string(out)
}

type fixture struct {
	projects *Projects
	sessions *Sessions
	rec      *recorder
	repo     string
	data     string
}

// newFixture runs script with /bin/sh in place of the agent CLI.
func newFixture(t *testing.T, script string) fixture {
	t.Helper()
	repo, data := t.TempDir(), t.TempDir()
	gitIn(t, repo, "init", "-q", "-b", "main")
	if err := os.WriteFile(filepath.Join(repo, "file.txt"), []byte("original\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	gitIn(t, repo, "add", ".")
	gitIn(t, repo, "commit", "-qm", "init")
	store, err := sqlite.Open(filepath.Join(data, "luna.db"))
	if err != nil {
		t.Fatal(err)
	}
	// Existing fake-agent tests assert exact echoed text; official_test.go verifies default-on behavior.
	if err := store.SetSetting(officialPluginPrefix+promptSystemCommand, "off"); err != nil {
		t.Fatal(err)
	}
	if err := store.SetSetting(officialPluginPrefix+visualsCommand, "off"); err != nil {
		t.Fatal(err)
	}
	rec := &recorder{out: map[string]*strings.Builder{}, status: map[string]string{}, code: map[string]int{},
		shell: map[string]int{}, items: map[string]map[int]core.Item{}}
	sh := terminal.Driver{Path: "/bin/sh", Args: []string{"-c", script}}
	agents := Agents{CLIs: map[string]drivers.Driver{core.AgentClaudeTerminal: sh}, Shell: sh,
		Chats: map[string]drivers.Converser{}}
	fake := fakeChat{acp.Driver{Path: os.Args[0], Env: append(os.Environ(), "LUNA_FAKE_AGENT=1")}}
	for _, id := range []string{core.AgentClaudeACP, core.AgentCodex, core.AgentOpenCode} {
		agents.Chats[id] = fake
	}
	sessions, err := NewSessions(store, agents, rec, filepath.Join(data, "worktrees"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { sessions.Shutdown(); _ = store.Close() })
	return fixture{NewProjects(store), sessions, rec, repo, data}
}

func (f fixture) session(t *testing.T, title string) core.Session {
	t.Helper()
	p, err := f.projects.Add(f.repo)
	if err != nil {
		t.Fatal(err)
	}
	v, err := f.sessions.Create(p.ID, core.AgentClaudeTerminal, title, false, true)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func (f fixture) start(t *testing.T, id string) {
	t.Helper()
	if err := f.sessions.Start(context.Background(), id, 80, 24); err != nil {
		t.Fatal(err)
	}
}

func TestParallelSessionsAreIsolated(t *testing.T) {
	f := newFixture(t, "read line; echo $line > file.txt; echo wrote:$line; read more")
	a, b := f.session(t, "Paginação em /pedidos"), f.session(t, "Paginação em /pedidos")
	if a.Branch == b.Branch || a.Worktree == b.Worktree {
		t.Fatalf("sessions share a branch or folder: %+v %+v", a, b)
	}
	if a.Branch != "feat/paginacao-em-pedidos" || !strings.HasPrefix(b.Branch, "feat/paginacao-em-pedidos-") {
		t.Errorf("branches %q %q", a.Branch, b.Branch)
	}
	f.start(t, a.ID)
	f.start(t, b.ID)
	for id, word := range map[string]string{a.ID: "alpha", b.ID: "beta"} {
		if err := f.sessions.Write(id, word+"\r"); err != nil {
			t.Fatal(err)
		}
		eventually(t, word, func() bool { return strings.Contains(f.rec.text(id), "wrote:"+word) })
	}
	for dir, want := range map[string]string{a.Worktree: "alpha\n", b.Worktree: "beta\n", f.repo: "original\n"} {
		got, err := os.ReadFile(filepath.Join(dir, "file.txt"))
		if err != nil || string(got) != want {
			t.Errorf("%s: %q %v, want %q", dir, got, err, want)
		}
	}
	if snap := f.sessions.Attach(a.ID); snap.Seq == 0 || !strings.Contains(string(snap.Data), "wrote:alpha") ||
		strings.Contains(string(snap.Data), "beta") || snap.ExitCode != nil {
		t.Errorf("snapshot %d %q %v", snap.Seq, snap.Data, snap.ExitCode)
	}
}

func TestResizeAndExitCode(t *testing.T) {
	f := newFixture(t, "read line; stty size; exit 7")
	v := f.session(t, "x")
	f.start(t, v.ID)
	if err := f.sessions.Resize(v.ID, 100, 30); err != nil {
		t.Fatal(err)
	}
	if err := f.sessions.Write(v.ID, "olá\r"); err != nil {
		t.Fatal(err)
	}
	eventually(t, "exit", func() bool { return f.sessions.Attach(v.ID).ExitCode != nil })
	snap := f.sessions.Attach(v.ID)
	if *snap.ExitCode != 7 || !strings.Contains(string(snap.Data), "30 100") {
		t.Fatalf("code %d, output %q", *snap.ExitCode, snap.Data)
	}
	if err := f.sessions.Write(v.ID, "x"); !errors.Is(err, core.ErrNotRunning) {
		t.Fatalf("got %v, want not_running", err)
	}
}

func TestStopKillsProcessGroupAndKeepsFiles(t *testing.T) {
	// Parent and child both ignore SIGHUP, so only SIGKILL on the group works.
	f := newFixture(t, "trap '' HUP; sleep 60 & echo child:$!; wait")
	v := f.session(t, "x")
	f.start(t, v.ID)
	eventually(t, "child pid", func() bool { return strings.Contains(f.rec.text(v.ID), "\n") })
	pid, err := strconv.Atoi(strings.TrimSpace(strings.SplitN(f.rec.text(v.ID), "child:", 2)[1]))
	if err != nil {
		t.Fatal(err)
	}
	f.sessions.Stop(v.ID)
	eventually(t, "child to die", func() bool { return !alive(pid) })
	if f.rec.status[v.ID] != core.StatusExited {
		t.Errorf("status %q", f.rec.status[v.ID])
	}
	if _, err := os.Stat(v.Worktree); err != nil {
		t.Error("stop removed the worktree:", err)
	}
}

func TestDeleteReportsLossAndRemovesEverything(t *testing.T) {
	f := newFixture(t, "sleep 60")
	v := f.session(t, "x")
	f.start(t, v.ID)
	write := func(name string) {
		if err := os.WriteFile(filepath.Join(v.Worktree, name), []byte("x\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("committed.txt")
	gitIn(t, v.Worktree, "add", ".")
	gitIn(t, v.Worktree, "commit", "-qm", "work")
	write("file.txt")
	write("new.txt")

	loss, err := f.sessions.DeletePreview(v.ID)
	if err != nil || loss != (Loss{Uncommitted: 2, Unpushed: 1}) {
		t.Fatalf("loss %+v %v", loss, err)
	}
	if err := f.projects.Remove(v.ProjectID); !errors.Is(err, core.ErrHasSessions) {
		t.Fatalf("got %v, want project_has_sessions", err)
	}
	if err := f.sessions.Delete(v.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(v.Worktree); !os.IsNotExist(err) {
		t.Error("worktree still there:", err)
	}
	if branches := gitIn(t, f.repo, "branch", "--list", "luna/*"); branches != "" {
		t.Error("branch still there:", branches)
	}
	if left, _ := f.sessions.List(); len(left) != 0 {
		t.Error("record still there:", left)
	}
}

func TestDeletePreviewIgnoresMissingBranch(t *testing.T) {
	f := newFixture(t, "true")
	v := f.session(t, "x")
	gitIn(t, f.repo, "worktree", "remove", "--force", v.Worktree)
	gitIn(t, f.repo, "branch", "-D", v.Branch)

	loss, err := f.sessions.DeletePreview(v.ID)
	if err != nil || loss != (Loss{}) {
		t.Fatalf("loss %+v %v, want zero loss and nil err", loss, err)
	}
	if err := f.sessions.Delete(v.ID); err != nil {
		t.Fatalf("delete failed: %v", err)
	}
}

func TestOwnsRejectsPathsOutsideWorktrees(t *testing.T) {
	f := newFixture(t, "true")
	root := filepath.Join(f.data, "worktrees")
	link := filepath.Join(root, "link")
	if err := os.Symlink(f.repo, link); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{f.repo, root, link, filepath.Join(root, "..", "luna.db")} {
		if f.sessions.owns(path) {
			t.Errorf("owns(%q) = true", path)
		}
	}
}

// alive treats a zombie as dead: it only waits to be reaped.
func alive(pid int) bool {
	if syscall.Kill(pid, 0) != nil {
		return false
	}
	stat, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
	return err == nil && !strings.Contains(string(stat), ") Z ")
}
