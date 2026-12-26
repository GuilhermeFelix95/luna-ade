package git

import "luna/internal/core"

// FirstFiles lists what the first commit of a repository would take in: every
// file not ignored.
func FirstFiles(dir string) ([]string, error) {
	out, err := runRawRead(dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
	return paths(out), err
}

// FirstCommit commits the folder as it is, even when it has no files. The
// user's hooks run, as in any commit of theirs.
func FirstCommit(dir string) error {
	if _, err := run(dir, "var", "GIT_AUTHOR_IDENT"); err != nil {
		return core.ErrNoIdentity
	}
	if _, err := run(dir, "add", "-A"); err != nil {
		return err
	}
	_, err := long(dir, nil, "git", "commit", "--quiet", "--allow-empty", "-m", "primeiro commit")
	return err
}
