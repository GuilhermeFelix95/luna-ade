package core

// Identity keeps a copy built from the code apart from an installed Luna, so
// both can be open: own window id and icon, own data.
type Identity struct {
	ID     string // application id: single instance, desktop entry and icon
	Name   string
	Folder string // under the user's data directory
}

// IdentityOf says which one a build is: only a release has a version.
func IdentityOf(version string) Identity {
	if version == "" {
		return Identity{ID: "dev.luna.app.dev", Name: "Luna Dev", Folder: "luna-dev"}
	}
	return Identity{ID: "dev.luna.app", Name: "Luna", Folder: "luna"}
}
