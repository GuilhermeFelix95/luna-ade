package core

import "testing"

func TestACopyBuiltFromTheCodeSharesNothingWithAnInstalledLuna(t *testing.T) {
	dev, release := IdentityOf(""), IdentityOf("0.1.0")
	if release != (Identity{ID: "dev.luna.app", Name: "Luna", Folder: "luna"}) {
		t.Fatalf("the release must keep the data people already have: %+v", release)
	}
	if dev.ID == release.ID || dev.Name == release.Name || dev.Folder == release.Folder {
		t.Fatalf("shared with the release: %+v", dev)
	}
}
