// Package sqlite persists projects and sessions (specs/dados.md).
package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf8"

	_ "modernc.org/sqlite" // pure Go driver

	"luna/internal/core"
)

// migrations are applied in order; the index is the schema version.
var migrations = []string{`
CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  path        TEXT NOT NULL UNIQUE,
  trusted_at  INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE TABLE agents (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  mode     TEXT NOT NULL CHECK (mode IN ('acp','terminal')),
  command  TEXT NOT NULL,
  args     TEXT NOT NULL DEFAULT '[]',
  env      TEXT NOT NULL DEFAULT '{}',
  builtin  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO agents (id, name, mode, command, builtin)
VALUES ('claude-terminal', 'Claude Code (terminal)', 'terminal', 'claude', 1);
CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id     TEXT NOT NULL REFERENCES agents(id),
  title        TEXT NOT NULL,
  branch       TEXT NOT NULL,
  base_commit  TEXT NOT NULL,
  worktree     TEXT NOT NULL,
  agent_ref    TEXT,
  status       TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  archived_at  INTEGER
);
`, `
INSERT INTO agents (id, name, mode, command, builtin)
VALUES ('claude-acp', 'Claude Code (conversa)', 'acp', 'claude-agent-acp', 1);
CREATE TABLE events (
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL,
  type        TEXT NOT NULL,
  payload     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`, `
CREATE TABLE accepted (
  session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  path         TEXT NOT NULL,
  fingerprint  TEXT NOT NULL,
  PRIMARY KEY (session_id, path)
);
`, `
ALTER TABLE sessions ADD COLUMN allow_all INTEGER NOT NULL DEFAULT 0;
INSERT INTO agents (id, name, mode, command, builtin) VALUES
('codex-acp', 'Codex (conversa)', 'acp', 'codex-acp', 1),
('opencode-acp', 'OpenCode (conversa)', 'acp', 'opencode', 1);
`, `
INSERT INTO agents (id, name, mode, command, builtin) VALUES
('antigravity-acp', 'Antigravity (conversa)', 'acp', 'agy', 1),
('codex-terminal', 'Codex (terminal)', 'terminal', 'codex', 1),
('opencode-terminal', 'OpenCode (terminal)', 'terminal', 'opencode', 1),
('antigravity-terminal', 'Antigravity (terminal)', 'terminal', 'agy', 1);
`, `
-- Where sessions with no project belong. It is never listed or returned.
INSERT INTO projects (id, name, path, created_at) VALUES ('', '', '', 0);
`, `
INSERT INTO agents (id, name, mode, command, builtin) VALUES ('luna-native', 'Luna (API própria)', 'acp', '', 1);
CREATE TABLE native_state (session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, history TEXT NOT NULL DEFAULT '', usage TEXT NOT NULL DEFAULT '');
`, `
ALTER TABLE native_state ADD COLUMN compact TEXT NOT NULL DEFAULT '';
`, `
CREATE INDEX IF NOT EXISTS idx_sessions_project_id ON sessions(project_id);
ALTER TABLE native_state ADD COLUMN agy_conv TEXT NOT NULL DEFAULT '';
`, `
ALTER TABLE sessions ADD COLUMN pinned_at INTEGER NOT NULL DEFAULT 0;
`, `
CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
	session_id UNINDEXED,
	seq UNINDEXED,
	text,
	tokenize='trigram remove_diacritics 1'
);
INSERT INTO events_fts(session_id, seq, text)
	SELECT session_id, seq, COALESCE(json_extract(payload, '$.text'), '')
	FROM events
	WHERE type IN ('user', 'message') AND COALESCE(json_extract(payload, '$.text'), '') != '';
`, `
CREATE TABLE IF NOT EXISTS native_history (
	session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
	idx        INTEGER NOT NULL,
	payload    TEXT NOT NULL,
	PRIMARY KEY (session_id, idx)
);
`, `
DELETE FROM settings
WHERE (key LIKE 'question:%' OR key LIKE 'prep_due:%' OR key LIKE 'pushed:%' OR key LIKE 'browser:%')
	AND substr(key, instr(key, ':') + 1) NOT IN (SELECT id FROM sessions);
`, `
ALTER TABLE sessions ADD COLUMN parent_id TEXT NOT NULL DEFAULT '';
`, `
-- Branch per request used to be on by default: keep it for who already used the plugin.
INSERT OR IGNORE INTO settings (key, value)
SELECT 'plugin:worktree-por-conversa:branch_per_request', 'on' FROM settings
WHERE key = 'plugin:worktree-por-conversa' AND value = 'on';
`, `
-- Official plugins used to arrive on: an install already in use keeps them.
INSERT OR IGNORE INTO settings (key, value)
SELECT 'official-plugin:' || column1, 'on'
FROM (VALUES ('luna-prompt-system'), ('luna-visuals'), ('luna-browser'), ('luna-plan'))
-- The project with an empty id comes with every database.
WHERE EXISTS (SELECT 1 FROM projects WHERE id != '') OR EXISTS (SELECT 1 FROM settings);
`, `
-- These two switches did nothing until 0.1.24, which gave them an effect with
-- them left on: nobody had chosen it.
UPDATE settings SET value = 'off'
WHERE key IN ('official-plugin:luna-plan', 'official-plugin:luna-browser');
DELETE FROM settings WHERE key LIKE 'browser:%' AND value = 'auto';
`}

// Store is a SQLite database.
type Store struct{ db *sql.DB }

// Open creates or migrates the database at path, readable only by the user.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	// Create the file first so SQLite inherits the permissions.
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := f.Close(); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", address(path))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err := migrate(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	return &Store{db}, nil
}

// address is the URI SQLite opens path with, so no character of it is read as an
// option.
func address(path string) string {
	// A Windows path goes as /C:/folder/file.
	slashed := filepath.ToSlash(path)
	if filepath.VolumeName(path) != "" {
		slashed = "/" + slashed
	}
	uri := url.URL{Scheme: "file", Path: slashed, RawQuery: "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"}
	return uri.String()
}

func migrate(db *sql.DB) error {
	var version int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version >= len(migrations) {
		return nil
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, m := range migrations[version:] {
		if _, err := tx.Exec(m); err != nil {
			return err
		}
	}
	// PRAGMA takes no placeholders; the value is a constant of this binary.
	if _, err := tx.Exec("PRAGMA user_version = " + strconv.Itoa(len(migrations))); err != nil {
		return err
	}
	return tx.Commit()
}

// Close releases the database.
func (s *Store) Close() error { return s.db.Close() }

const projectColumns = "id, name, path, created_at"

func scanProject(row interface{ Scan(...any) error }) (p core.Project, err error) {
	err = row.Scan(&p.ID, &p.Name, &p.Path, &p.CreatedAt)
	return p, notFound(err)
}

// Projects returns all projects, oldest first.
func (s *Store) Projects() ([]core.Project, error) {
	return list(s.db, "SELECT "+projectColumns+" FROM projects WHERE id <> '' ORDER BY created_at, name", scanProject)
}

// Project returns one project.
func (s *Store) Project(id string) (core.Project, error) {
	return scanProject(s.db.QueryRow("SELECT "+projectColumns+" FROM projects WHERE id = ? AND id <> ''", id))
}

// AddProject inserts p, or returns the project already at that path.
func (s *Store) AddProject(p core.Project) (core.Project, error) {
	_, err := s.db.Exec("INSERT INTO projects (id, name, path, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(path) DO NOTHING",
		p.ID, p.Name, p.Path, p.CreatedAt)
	if err != nil {
		return core.Project{}, err
	}
	return scanProject(s.db.QueryRow("SELECT "+projectColumns+" FROM projects WHERE path = ?", p.Path))
}

// RemoveProject deletes Luna's record only; it fails while sessions exist.
func (s *Store) RemoveProject(id string) error {
	var n int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM sessions WHERE project_id = ?", id).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return core.ErrHasSessions
	}
	return one(s.db.Exec("DELETE FROM projects WHERE id = ? AND id <> ''", id))
}

const sessionColumns = "id, project_id, agent_id, title, branch, base_commit, worktree, status, created_at, updated_at, COALESCE(pinned_at, 0), COALESCE(archived_at, 0), allow_all, parent_id"

func scanSession(row interface{ Scan(...any) error }) (v core.Session, err error) {
	err = row.Scan(&v.ID, &v.ProjectID, &v.AgentID, &v.Title, &v.Branch, &v.BaseCommit,
		&v.Worktree, &v.Status, &v.CreatedAt, &v.UpdatedAt, &v.PinnedAt, &v.ArchivedAt, &v.AllowAll, &v.ParentID)
	return v, notFound(err)
}

// Sessions returns all sessions, archived ones included, oldest first.
func (s *Store) Sessions() ([]core.Session, error) {
	return list(s.db, "SELECT "+sessionColumns+" FROM sessions ORDER BY created_at, title", scanSession)
}

// Session returns one session.
func (s *Store) Session(id string) (core.Session, error) {
	return scanSession(s.db.QueryRow("SELECT "+sessionColumns+" FROM sessions WHERE id = ?", id))
}

// AddSession inserts v.
func (s *Store) AddSession(v core.Session) error {
	_, err := s.db.Exec(`INSERT INTO sessions (id, project_id, agent_id, title, branch, base_commit, worktree, status, created_at, updated_at, allow_all)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		v.ID, v.ProjectID, v.AgentID, v.Title, v.Branch, v.BaseCommit, v.Worktree, v.Status, v.CreatedAt, v.UpdatedAt, v.AllowAll)
	return err
}

// SetParent records the conversation a session in a worktree was opened from.
func (s *Store) SetParent(id, parentID string) error {
	return one(s.db.Exec("UPDATE sessions SET parent_id = ? WHERE id = ?", parentID, id))
}

// SetStatus updates a session's status.
func (s *Store) SetStatus(id, status string, at int64) error {
	return one(s.db.Exec("UPDATE sessions SET status = ?, updated_at = ? WHERE id = ?", status, at, id))
}

// ExitAll marks every session as exited; no process survives a restart.
func (s *Store) ExitAll() error {
	_, err := s.db.Exec("UPDATE sessions SET status = ?", core.StatusExited)
	return err
}

// Archive hides a session; at = 0 brings it back.
func (s *Store) Archive(id string, at int64) error {
	return one(s.db.Exec("UPDATE sessions SET archived_at = NULLIF(?, 0) WHERE id = ?", at, id))
}

// Pin pins a session at the top of its project; at = 0 unpins it.
func (s *Store) Pin(id string, at int64) error {
	return one(s.db.Exec("UPDATE sessions SET pinned_at = ? WHERE id = ?", at, id))
}

// SearchSessions matches sessions by title, branch or user/agent message text.
func (s *Store) SearchSessions(query string, limit int) ([]core.SessionHit, error) {
	q := strings.TrimSpace(query)
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	if q == "" {
		rows, err := s.db.Query(`SELECT id, project_id, title, branch, status
			FROM sessions ORDER BY (pinned_at > 0) DESC, pinned_at DESC, updated_at DESC LIMIT ?`, limit)
		if err != nil {
			return nil, err
		}
		defer func() { _ = rows.Close() }()
		out := []core.SessionHit{}
		for rows.Next() {
			var h core.SessionHit
			if err := rows.Scan(&h.SessionID, &h.ProjectID, &h.Title, &h.Branch, &h.Status); err != nil {
				return nil, err
			}
			out = append(out, h)
		}
		return out, rows.Err()
	}

	pattern := "%" + escapeLike(q) + "%"
	lower := strings.ToLower(q)
	// FTS5 trigram requires at least 3 characters; for shorter queries match title and branch only.
	if utf8.RuneCountInString(q) < 3 {
		rows, err := s.db.Query(`SELECT id, project_id, title, branch, status
			FROM sessions
			WHERE title LIKE ? ESCAPE '\' OR branch LIKE ? ESCAPE '\'
			ORDER BY (pinned_at > 0) DESC, pinned_at DESC, updated_at DESC
			LIMIT ?`, pattern, pattern, limit)
		if err != nil {
			return nil, err
		}
		defer func() { _ = rows.Close() }()
		out := []core.SessionHit{}
		for rows.Next() {
			var h core.SessionHit
			if err := rows.Scan(&h.SessionID, &h.ProjectID, &h.Title, &h.Branch, &h.Status); err != nil {
				return nil, err
			}
			if strings.Contains(strings.ToLower(h.Title), lower) {
				h.Match = "title"
			} else {
				h.Match = "branch"
			}
			out = append(out, h)
		}
		return out, rows.Err()
	}

	ftsQuery := `"` + strings.ReplaceAll(q, `"`, `""`) + `"`
	// Gather latest matching message text per session from FTS5 index.
	msgHits := map[string]string{}
	ftsRows, err := s.db.Query(`SELECT session_id, text FROM events_fts
		WHERE events_fts MATCH ? ORDER BY seq DESC LIMIT ?`, ftsQuery, limit*4)
	if err != nil {
		return nil, err
	}
	for ftsRows.Next() {
		var sid, text string
		if err := ftsRows.Scan(&sid, &text); err != nil {
			_ = ftsRows.Close()
			return nil, err
		}
		if _, exists := msgHits[sid]; !exists {
			msgHits[sid] = text
		}
	}
	if err := ftsRows.Close(); err != nil {
		return nil, err
	}

	// Build query matching title, branch, or any session hit in FTS5.
	var args []any
	var where strings.Builder
	where.WriteString(`title LIKE ? ESCAPE '\' OR branch LIKE ? ESCAPE '\'`)
	args = append(args, pattern, pattern)
	if len(msgHits) > 0 {
		where.WriteString(" OR id IN (")
		first := true
		for sid := range msgHits {
			if !first {
				where.WriteByte(',')
			}
			first = false
			where.WriteByte('?')
			args = append(args, sid)
		}
		where.WriteByte(')')
	}
	args = append(args, limit)
	rows, err := s.db.Query(`SELECT id, project_id, title, branch, status
		FROM sessions
		WHERE `+where.String()+`
		ORDER BY (pinned_at > 0) DESC, pinned_at DESC, updated_at DESC
		LIMIT ?`, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []core.SessionHit{}
	for rows.Next() {
		var h core.SessionHit
		if err := rows.Scan(&h.SessionID, &h.ProjectID, &h.Title, &h.Branch, &h.Status); err != nil {
			return nil, err
		}
		switch {
		case strings.Contains(strings.ToLower(h.Title), lower):
			h.Match = "title"
		case strings.Contains(strings.ToLower(h.Branch), lower):
			h.Match = "branch"
		default:
			if text, ok := msgHits[h.SessionID]; ok {
				h.Match = "message"
				h.Snippet = snippet(text, lower)
			}
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

func snippet(text, lowerQuery string) string {
	clean := strings.Join(strings.Fields(text), " ")
	idx := strings.Index(strings.ToLower(clean), lowerQuery)
	if idx < 0 {
		return trimRunes(clean, 100)
	}
	start := idx - 32
	if start < 0 {
		start = 0
	}
	for start > 0 && !utf8.RuneStart(clean[start]) {
		start--
	}
	part := trimRunes(clean[start:], 100)
	if start > 0 {
		return "…" + part
	}
	return part
}

func trimRunes(s string, max int) string {
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return string(runes[:max]) + "…"
}

// Rename changes a session's title.
func (s *Store) Rename(id, title string) error {
	return one(s.db.Exec("UPDATE sessions SET title = ? WHERE id = ?", title, id))
}

// DeleteSession removes the record along with its FTS index rows and
// session-scoped settings.
func (s *Store) DeleteSession(id string) error {
	if err := one(s.db.Exec("DELETE FROM sessions WHERE id = ?", id)); err != nil {
		return err
	}
	_, _ = s.db.Exec("DELETE FROM events_fts WHERE session_id = ?", id)
	_, _ = s.db.Exec("DELETE FROM settings WHERE key IN (?, ?, ?, ?)",
		"question:"+id, "prep_due:"+id, "pushed:"+id, "browser:"+id)
	return nil
}

// CompactIfNeeded runs VACUUM when at least half of the database pages are free
// (and at least 128 pages are free), reclaiming disk space without slowing down
// startup.
func (s *Store) CompactIfNeeded() error {
	var pageCount, freeCount int64
	if err := s.db.QueryRow("PRAGMA page_count").Scan(&pageCount); err != nil {
		return err
	}
	if err := s.db.QueryRow("PRAGMA freelist_count").Scan(&freeCount); err != nil {
		return err
	}
	if freeCount >= 128 && freeCount*2 >= pageCount {
		_, err := s.db.Exec("VACUUM")
		return err
	}
	return nil
}

func list[T any](db *sql.DB, query string, scan func(interface{ Scan(...any) error }) (T, error)) ([]T, error) {
	rows, err := db.Query(query)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []T{}
	for rows.Next() {
		v, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func one(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errors.Join(core.ErrNotFound, err)
	}
	return nil
}

func notFound(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return core.ErrNotFound
	}
	return err
}

// NextSeq returns the next event sequence number for a session without reading
// any event payloads.
func (s *Store) NextSeq(sessionID string) (int, error) {
	var next int
	err := s.db.QueryRow("SELECT COALESCE(MAX(seq) + 1, 0) FROM events WHERE session_id = ?", sessionID).Scan(&next)
	return next, err
}

// PutItem inserts or replaces a conversation item.
func (s *Store) PutItem(sessionID string, item core.Item, at int64) error {
	payload, err := json.Marshal(item)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(`INSERT INTO events (session_id, seq, type, payload, created_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(session_id, seq) DO UPDATE SET type = excluded.type, payload = excluded.payload`,
		sessionID, item.Seq, item.Type, string(payload), at)
	if err != nil {
		return err
	}
	if item.Type == core.ItemUser || item.Type == core.ItemMessage {
		_, _ = s.db.Exec("DELETE FROM events_fts WHERE session_id = ? AND seq = ?", sessionID, item.Seq)
		if item.Text != "" {
			_, _ = s.db.Exec("INSERT INTO events_fts(session_id, seq, text) VALUES (?, ?, ?)", sessionID, item.Seq, item.Text)
		}
	}
	return nil
}

func scanItems(rows *sql.Rows) ([]core.Item, error) {
	items := []core.Item{}
	for rows.Next() {
		var payload string
		var item core.Item
		var created int64
		if err := rows.Scan(&payload, &created); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(payload), &item); err != nil {
			return nil, err
		}
		if item.At == 0 {
			item.At = created // saved before items carried their time
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// Items returns a session's conversation in order.
func (s *Store) Items(sessionID string) ([]core.Item, error) {
	rows, err := s.db.Query("SELECT payload, created_at FROM events WHERE session_id = ? ORDER BY seq", sessionID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	return scanItems(rows)
}

// ItemsPage returns up to limit items before beforeSeq (or the latest when beforeSeq <= 0),
// ordered by ascending seq, plus whether older items exist.
func (s *Store) ItemsPage(sessionID string, beforeSeq, limit int) ([]core.Item, bool, error) {
	if limit <= 0 {
		limit = 40
	}
	var (
		rows *sql.Rows
		err  error
	)
	if beforeSeq > 0 {
		rows, err = s.db.Query(
			"SELECT payload, created_at FROM events WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?",
			sessionID, beforeSeq, limit+1,
		)
	} else {
		rows, err = s.db.Query(
			"SELECT payload, created_at FROM events WHERE session_id = ? ORDER BY seq DESC LIMIT ?",
			sessionID, limit+1,
		)
	}
	if err != nil {
		return nil, false, err
	}
	defer func() { _ = rows.Close() }()
	items, err := scanItems(rows)
	if err != nil {
		return nil, false, err
	}
	hasMore := len(items) > limit
	if hasMore {
		items = items[:limit]
	}
	for i, j := 0, len(items)-1; i < j; i, j = i+1, j-1 {
		items[i], items[j] = items[j], items[i]
	}
	return items, hasMore, nil
}

// DeleteItemsFrom removes conversation items with seq >= fromSeq for a session.
func (s *Store) DeleteItemsFrom(sessionID string, fromSeq int) error {
	if _, err := s.db.Exec("DELETE FROM events WHERE session_id = ? AND seq >= ?", sessionID, fromSeq); err != nil {
		return err
	}
	_, _ = s.db.Exec("DELETE FROM events_fts WHERE session_id = ? AND seq >= ?", sessionID, fromSeq)
	return nil
}

// AgentRef is the agent's own id of the session's conversation, or "".
func (s *Store) AgentRef(sessionID string) (ref string, err error) {
	err = s.db.QueryRow("SELECT COALESCE(agent_ref, '') FROM sessions WHERE id = ?", sessionID).Scan(&ref)
	return ref, notFound(err)
}

// SetAgentRef records the agent's id of the conversation.
func (s *Store) SetAgentRef(sessionID, ref string) error {
	return one(s.db.Exec("UPDATE sessions SET agent_ref = ? WHERE id = ?", ref, sessionID))
}

// SetAgent changes the session's provider.
func (s *Store) SetAgent(sessionID, agentID string) error {
	return one(s.db.Exec("UPDATE sessions SET agent_id = ? WHERE id = ?", agentID, sessionID))
}

// Setting returns a preference, or "" if unset. Secrets never go here.
func (s *Store) Setting(key string) (string, error) {
	var value string
	err := s.db.QueryRow("SELECT value FROM settings WHERE key = ?", key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return value, err
}

// SetSetting stores a preference.
func (s *Store) SetSetting(key, value string) error {
	_, err := s.db.Exec("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value)
	return err
}

// HasSetting reports whether key exists in settings.
func (s *Store) HasSetting(key string) (bool, error) {
	var exists int
	err := s.db.QueryRow("SELECT 1 FROM settings WHERE key = ? LIMIT 1", key).Scan(&exists)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

// CountSettingsByPrefix returns how many settings keys start with prefix.
func (s *Store) CountSettingsByPrefix(prefix string) (int, error) {
	var n int
	err := s.db.QueryRow("SELECT COUNT(*) FROM settings WHERE key >= ? AND key < ?", prefix, prefix+"\xff").Scan(&n)
	return n, err
}

// EnsureAgent registers a plugin-provided conversation driver in the agents
// table so sessions referencing it satisfy the foreign key. Built-in agents are
// never overwritten.
func (s *Store) EnsureAgent(id, name string) error {
	_, err := s.db.Exec(
		`INSERT INTO agents (id, name, mode, command, builtin) VALUES (?, ?, 'acp', '', 0)
		 ON CONFLICT(id) DO UPDATE SET name = excluded.name WHERE builtin = 0`,
		id, name,
	)
	return err
}

// Accepted maps each file the user accepted to the content seen then.
func (s *Store) Accepted(sessionID string) (map[string]string, error) {
	rows, err := s.db.Query("SELECT path, fingerprint FROM accepted WHERE session_id = ?", sessionID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	accepted := map[string]string{}
	for rows.Next() {
		var path, fingerprint string
		if err := rows.Scan(&path, &fingerprint); err != nil {
			return nil, err
		}
		accepted[path] = fingerprint
	}
	return accepted, rows.Err()
}

// SetAccepted records an acceptance; an empty fingerprint removes it.
func (s *Store) SetAccepted(sessionID, path, fingerprint string) error {
	if fingerprint == "" {
		_, err := s.db.Exec("DELETE FROM accepted WHERE session_id = ? AND path = ?", sessionID, path)
		return err
	}
	_, err := s.db.Exec(`INSERT INTO accepted (session_id, path, fingerprint) VALUES (?, ?, ?)
		ON CONFLICT(session_id, path) DO UPDATE SET fingerprint = excluded.fingerprint`, sessionID, path, fingerprint)
	return err
}

// NativeState reads the private native-agent state for an existing session.
func (s *Store) NativeState(id, field string) (string, error) {
	var query string
	switch field {
	case "history":
		query = "SELECT history FROM native_state WHERE session_id = ?"
	case "usage":
		query = "SELECT usage FROM native_state WHERE session_id = ?"
	case "compact":
		query = "SELECT compact FROM native_state WHERE session_id = ?"
	case "agy_conv":
		query = "SELECT agy_conv FROM native_state WHERE session_id = ?"
	default:
		return "", errors.New("invalid native state field")
	}
	var value string
	err := s.db.QueryRow(query, id).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return value, err
}

// SetNativeState writes one field while retaining the other; its row cascades
// when the session or its project is deleted.
func (s *Store) SetNativeState(id, field, value string) error {
	var query string
	switch field {
	case "history":
		query = "INSERT INTO native_state(session_id,history) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET history=excluded.history"
	case "compact":
		query = "INSERT INTO native_state(session_id,compact) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET compact=excluded.compact"
	case "usage":
		query = "INSERT INTO native_state(session_id,usage) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET usage=excluded.usage"
	case "agy_conv":
		query = "INSERT INTO native_state(session_id,agy_conv) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET agy_conv=excluded.agy_conv"
	default:
		return errors.New("invalid native state field")
	}
	_, err := s.db.Exec(query, id, value)
	return err
}

// UpdateBranch updates the recorded branch of an isolated session.
func (s *Store) UpdateBranch(id, branch string, at int64) error {
	_, err := s.db.Exec("UPDATE sessions SET branch = ?, updated_at = ? WHERE id = ?", branch, at, id)
	return err
}

// AppendNativeMessages writes incremental native agent history rows starting at
// startIdx. When startIdx == 0, any previous rows for the session are replaced.
func (s *Store) AppendNativeMessages(sessionID string, startIdx int, payloads []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if startIdx == 0 {
		if _, err := tx.Exec("DELETE FROM native_history WHERE session_id = ?", sessionID); err != nil {
			return err
		}
	}
	stmt, err := tx.Prepare("INSERT OR REPLACE INTO native_history (session_id, idx, payload) VALUES (?, ?, ?)")
	if err != nil {
		return err
	}
	defer func() { _ = stmt.Close() }()
	for i, p := range payloads {
		if _, err := stmt.Exec(sessionID, startIdx+i, p); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// LoadNativeMessages returns all incremental native history rows for a session
// in order. Returns nil when none exist (caller falls back to legacy blob).
func (s *Store) LoadNativeMessages(sessionID string) ([]string, error) {
	rows, err := s.db.Query("SELECT payload FROM native_history WHERE session_id = ? ORDER BY idx", sessionID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ArchiveCopy clears the removed worktree and archives its history in one write.
func (s *Store) ArchiveCopy(id, folder string, at int64) error {
	return one(s.db.Exec("UPDATE sessions SET archived_at = ?, branch = '', base_commit = '', worktree = ? WHERE id = ?", at, folder, id))
}
