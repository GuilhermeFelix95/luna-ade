package services

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"luna/internal/core"
)

// identity makes commits work without the machine's git configuration.
func identity(t *testing.T) {
	t.Helper()
	for k, v := range map[string]string{
		"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
		"GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t",
		"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1",
	} {
		t.Setenv(k, v)
	}
}

func (f fixture) accept(t *testing.T, id, file string) {
	t.Helper()
	if err := f.sessions.Accept(id, file, f.diff(t, id, file).Fingerprint); err != nil {
		t.Fatal(file, err)
	}
}

func (f fixture) publication(t *testing.T, id string) Publication {
	t.Helper()
	p, err := f.sessions.Publication(id)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// The acceptance criterion of M5: commit what was accepted, push and open a PR.
func TestCommitPushAndPullRequest(t *testing.T) {
	identity(t)
	// A fake gh: logged in, and records how it was called.
	bin := t.TempDir()
	calls := filepath.Join(bin, "calls")
	write(t, filepath.Join(bin, "gh"), "#!/bin/sh\n[ \"$1\" = auth ] && exit 0\nprintf '%s\\n' \"$@\" > "+calls+"\necho https://github.com/o/r/pull/1\n")
	if err := os.Chmod(filepath.Join(bin, "gh"), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))

	f := newFixture(t, "true")
	v := f.session(t, "x")
	at := func(name string) string { return filepath.Join(v.Worktree, name) }
	write(t, at("new [1].txt"), "new\n")
	write(t, at("left.txt"), "not accepted\n")
	if err := os.Remove(at("file.txt")); err != nil {
		t.Fatal(err)
	}
	gitIn(t, v.Worktree, "add", "left.txt") // staged by the agent

	if err := f.sessions.Commit(v.ID, "m"); !errors.Is(err, core.ErrNoneToCommit) {
		t.Fatalf("got %v, want nothing_to_commit", err)
	}
	f.accept(t, v.ID, "new [1].txt")
	f.accept(t, v.ID, "file.txt")
	if err := f.sessions.Commit(v.ID, "  "); !errors.Is(err, core.ErrNoMessage) {
		t.Fatalf("got %v, want empty_message", err)
	}
	if err := f.sessions.Commit(v.ID, "-m looks like a flag"); err != nil {
		t.Fatal(err)
	}
	if got := gitIn(t, v.Worktree, "show", "--name-status", "--format=%s", "HEAD"); got != "-m looks like a flag\n\nD\tfile.txt\nA\tnew [1].txt\n" {
		t.Fatalf("committed %q", got)
	}
	if got := f.files(t, v.ID); got != "D file.txt ok; A left.txt; A new [1].txt ok; " {
		t.Errorf("files %q", got)
	}

	p := f.publication(t, v.ID)
	if p.Committable != 0 || len(p.Outgoing) != 1 || len(p.Unreviewed) != 0 || p.PRBlocked != "no_remote" {
		t.Fatalf("publication %+v", p)
	}
	remote := t.TempDir()
	gitIn(t, remote, "init", "-q", "--bare")
	gitIn(t, v.Worktree, "remote", "add", "origin", remote)
	p = f.publication(t, v.ID)
	if p.Remote != "origin" || p.URL != remote || p.PRBlocked != "not_pushed" {
		t.Fatalf("publication %+v", p)
	}
	if _, err := f.sessions.CreatePR(v.ID, "t", ""); !errors.Is(err, core.ErrNotPushed) {
		t.Fatalf("got %v, want not_pushed", err)
	}
	if err := f.sessions.Push(v.ID, v.BaseCommit, p.URL); !errors.Is(err, core.ErrRepoChanged) {
		t.Fatalf("got %v, want repo_changed", err)
	}
	if err := f.sessions.Push(v.ID, p.Head, p.URL); err != nil {
		t.Fatal(err)
	}
	if got := strings.TrimSpace(gitIn(t, remote, "rev-parse", v.Branch)); got != p.Head {
		t.Fatalf("remote at %q", got)
	}
	p = f.publication(t, v.ID)
	if len(p.Outgoing) != 0 || p.PRBlocked != "" {
		t.Fatalf("publication %+v", p)
	}
	url, err := f.sessions.CreatePR(v.ID, "Title", "--web")
	if err != nil || url != "https://github.com/o/r/pull/1" {
		t.Fatalf("%q %v", url, err)
	}
	args, _ := os.ReadFile(calls)
	if want := "pr\ncreate\n--head=" + v.Branch + "\n--title=Title\n--body=--web\n"; string(args) != want {
		t.Errorf("gh called with %q", args)
	}
}

// Rejecting a committed change must not leave it in what gets pushed unnoticed.
func TestRejectingACommittedChangeCanBeCommitted(t *testing.T) {
	identity(t)
	f := newFixture(t, "true")
	v := f.session(t, "x")
	write(t, filepath.Join(v.Worktree, "file.txt"), "by the agent\n")
	gitIn(t, v.Worktree, "commit", "-qam", "agent")
	if p := f.publication(t, v.ID); !slices.Equal(p.Unreviewed, []string{"file.txt"}) {
		t.Fatalf("unreviewed %v", p.Unreviewed)
	}
	if err := f.sessions.Reject(v.ID, "file.txt", f.diff(t, v.ID, "file.txt").Fingerprint); err != nil {
		t.Fatal(err)
	}
	if p := f.publication(t, v.ID); p.Committable != 1 {
		t.Fatalf("publication %+v", p)
	}
	if err := f.sessions.Commit(v.ID, "undo"); err != nil {
		t.Fatal(err)
	}
	p := f.publication(t, v.ID)
	if p.Committable != 0 || len(p.Unreviewed) != 0 || len(p.Outgoing) != 2 {
		t.Fatalf("publication %+v", p)
	}
}

func TestCommitWithoutGitIdentityIsExplained(t *testing.T) {
	identity(t)
	f := newFixture(t, "true")
	v := f.session(t, "x")
	write(t, filepath.Join(v.Worktree, "file.txt"), "changed\n")
	f.accept(t, v.ID, "file.txt")
	t.Setenv("GIT_AUTHOR_NAME", "") // git refuses an empty name
	if err := f.sessions.Commit(v.ID, "m"); !errors.Is(err, core.ErrNoIdentity) {
		t.Fatalf("got %v, want no_identity", err)
	}
}
