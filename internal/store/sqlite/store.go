// Package sqlite persists projects and sessions (specs/dados.md).
package sqlite

import (
	"database/sql"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strconv"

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
	dsn := url.URL{Scheme: "file", Path: path, RawQuery: "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"}
	db, err := sql.Open("sqlite", dsn.String())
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

const projectColumns = "id, name, path, COALESCE(trusted_at, 0), created_at"

func scanProject(row interface{ Scan(...any) error }) (p core.Project, err error) {
	err = row.Scan(&p.ID, &p.Name, &p.Path, &p.TrustedAt, &p.CreatedAt)
	return p, notFound(err)
}

// Projects returns all projects, oldest first.
func (s *Store) Projects() ([]core.Project, error) {
	return list(s.db, "SELECT "+projectColumns+" FROM projects ORDER BY created_at, name", scanProject)
}

// Project returns one project.
func (s *Store) Project(id string) (core.Project, error) {
	return scanProject(s.db.QueryRow("SELECT "+projectColumns+" FROM projects WHERE id = ?", id))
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

// Trust records when the user trusted the project.
func (s *Store) Trust(id string, at int64) error {
	return one(s.db.Exec("UPDATE projects SET trusted_at = ? WHERE id = ?", at, id))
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
	return one(s.db.Exec("DELETE FROM projects WHERE id = ?", id))
}

const sessionColumns = "id, project_id, agent_id, title, branch, base_commit, worktree, status, created_at, updated_at, COALESCE(archived_at, 0)"

func scanSession(row interface{ Scan(...any) error }) (v core.Session, err error) {
	err = row.Scan(&v.ID, &v.ProjectID, &v.AgentID, &v.Title, &v.Branch, &v.BaseCommit,
		&v.Worktree, &v.Status, &v.CreatedAt, &v.UpdatedAt, &v.ArchivedAt)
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
	_, err := s.db.Exec(`INSERT INTO sessions (id, project_id, agent_id, title, branch, base_commit, worktree, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		v.ID, v.ProjectID, v.AgentID, v.Title, v.Branch, v.BaseCommit, v.Worktree, v.Status, v.CreatedAt, v.UpdatedAt)
	return err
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

// DeleteSession removes the record.
func (s *Store) DeleteSession(id string) error {
	return one(s.db.Exec("DELETE FROM sessions WHERE id = ?", id))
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
