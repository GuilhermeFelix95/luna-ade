package services

import (
	"bufio"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"luna/internal/core"
)

// A terminal session returns to the conversation it had. Its id is kept as the
// session's agent ref: Claude and OpenCode take one Luna chooses, Codex and
// Antigravity choose their own and it is read when the CLI ends. Only ids and
// folders are read, never what was said (specs/regras-de-negocio.md).

// pickRef: the conversation cannot be told apart, so the CLI lists them.
const pickRef = "?"

var (
	uuidRef     = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
	openCodeRef = regexp.MustCompile(`^ses_[0-9A-Za-z]+$`)
)

func newUUID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b) // never fails
	b[6], b[8] = b[6]&0x0f|0x40, b[8]&0x3f|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}

// cliDir is where a CLI keeps its data: the variable it honors, or under home.
func (s *Sessions) cliDir(variable string, name ...string) string {
	if dir := os.Getenv(variable); variable != "" && dir != "" {
		return dir
	}
	return filepath.Join(append([]string{s.Home}, name...)...)
}

func found(pattern string) bool {
	matches, err := filepath.Glob(pattern)
	return err == nil && len(matches) > 0
}

func (s *Sessions) agyConversation(ref string) string {
	return filepath.Join(s.cliDir("", ".gemini", "antigravity-cli"), "conversations", ref+".db")
}

// resumeArgs returns the arguments that bring the CLI back to the session's
// conversation, choosing and saving its id when the CLI allows that.
func (s *Sessions) resumeArgs(v core.Session) ([]string, error) {
	if s.Home == "" {
		return nil, nil
	}
	ref, err := s.store.AgentRef(v.ID)
	if err != nil {
		return nil, err
	}
	switch v.AgentID {
	case core.AgentClaudeTerminal:
		if !uuidRef.MatchString(ref) {
			ref = newUUID()
			return []string{"--session-id", ref}, s.store.SetAgentRef(v.ID, ref)
		}
		// Nothing was said yet: there is nothing to resume.
		if !found(filepath.Join(s.cliDir("CLAUDE_CONFIG_DIR", ".claude"), "projects", "*", ref+".jsonl")) {
			return []string{"--session-id", ref}, nil
		}
		return []string{"--resume", ref}, nil
	case core.AgentOpenCodeTerminal:
		if !openCodeRef.MatchString(ref) {
			ref = "ses_" + strings.ReplaceAll(newUUID(), "-", "")
			if err := s.store.SetAgentRef(v.ID, ref); err != nil {
				return nil, err
			}
		}
		return []string{"--standalone", "--session", ref}, nil // private server avoids managed port 49374 conflicts
	case core.AgentCodexTerminal:
		if ref == pickRef {
			return []string{"resume"}, nil
		}
		if uuidRef.MatchString(ref) && found(filepath.Join(s.cliDir("CODEX_HOME", ".codex"), "sessions", "*", "*", "*", "*-"+ref+".jsonl")) {
			return []string{"resume", ref}, nil
		}
	case core.AgentAntigravityTerminal:
		if uuidRef.MatchString(ref) && found(s.agyConversation(ref)) {
			return []string{"--conversation", ref}, nil
		}
	}
	return nil, nil
}

// capture saves the conversation a Codex or Antigravity run created. shared:
// another run of the same CLI was in the folder, so whose it is is unknown.
func (s *Sessions) capture(sessionID, agentID, dir string, started time.Time, shared bool) {
	if s.Home == "" {
		return
	}
	if prev, err := s.store.AgentRef(sessionID); err == nil && uuidRef.MatchString(prev) {
		return
	}
	// Filesystem mtime and JSONL timestamps may have second granularity.
	started = started.Truncate(time.Second)
	var ref string
	switch agentID {
	case core.AgentCodexTerminal:
		if ref = s.codexCreated(dir, started); ref != "" && shared {
			ref = pickRef
		}
	case core.AgentAntigravityTerminal:
		if !shared {
			ref = s.agyCreated(dir, started)
		}
	}
	if ref != "" {
		_ = s.store.SetAgentRef(sessionID, ref) // at worst a new conversation
	}
}

// codexCreated returns the newest conversation the codex screen began in dir
// since started. Each rollout file opens with a line saying who began it.
func (s *Sessions) codexCreated(dir string, started time.Time) (ref string) {
	var newest time.Time
	root := filepath.Join(s.cliDir("CODEX_HOME", ".codex"), "sessions")
	_ = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".jsonl") {
			return nil
		}
		if info, err := d.Info(); err != nil || info.ModTime().Before(started) {
			return nil
		}
		f, err := os.Open(path)
		if err != nil {
			return nil
		}
		defer f.Close()
		var first struct {
			Payload struct {
				ID         string    `json:"id"`
				Cwd        string    `json:"cwd"`
				Originator string    `json:"originator"`
				Timestamp  time.Time `json:"timestamp"`
			} `json:"payload"`
		}
		// The first value only: the rest of the file is the conversation.
		if json.NewDecoder(bufio.NewReader(io.LimitReader(f, 1<<20))).Decode(&first) != nil {
			return nil
		}
		p := first.Payload
		ours := p.Originator == "codex-tui" || p.Originator == "codex_cli_rs"
		if ours && p.Cwd == dir && uuidRef.MatchString(p.ID) && !p.Timestamp.Before(started) && p.Timestamp.After(newest) {
			ref, newest = p.ID, p.Timestamp
		}
		return nil
	})
	return ref
}

// agyCreated returns dir's last conversation, if this run wrote to it.
func (s *Sessions) agyCreated(dir string, started time.Time) string {
	data, err := os.ReadFile(filepath.Join(s.cliDir("", ".gemini", "antigravity-cli"), "cache", "last_conversations.json"))
	if err != nil {
		return ""
	}
	var last map[string]string
	if json.Unmarshal(data, &last) != nil || !uuidRef.MatchString(last[dir]) {
		return ""
	}
	if info, err := os.Stat(s.agyConversation(last[dir])); err != nil || info.ModTime().Before(started) {
		return ""
	}
	return last[dir]
}
