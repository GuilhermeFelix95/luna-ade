package services

import (
	"os"
	"path/filepath"
	"regexp"

	"luna/internal/core"
)

// A session with no project works in an empty folder of its own, which Luna
// makes and, with the session, removes.

var sessionID = regexp.MustCompile(`^[0-9a-f]{16}$`)

// scratch stands for the project of such a session. The id comes from the
// database: one that is not an id could point the folder anywhere.
func (s *Sessions) scratch(id string) (core.Project, error) {
	if !sessionID.MatchString(id) {
		return core.Project{}, core.ErrOutsidePath
	}
	return core.Project{Path: filepath.Join(s.scratches, id)}, nil
}

// newScratch makes the folder of the session id.
func (s *Sessions) newScratch(id string) (core.Project, error) {
	p, err := s.scratch(id)
	if err != nil {
		return p, err
	}
	return p, os.MkdirAll(p.Path, 0o700)
}

// folderOf is where the session's project is, or its own folder without one.
func (s *Sessions) folderOf(v core.Session) (core.Project, error) {
	if v.ProjectID == "" {
		return s.scratch(v.ID)
	}
	return s.store.Project(v.ProjectID)
}
