package services

import (
	"strings"
	"testing"
)

func TestOfficialPluginsCatalogAndSettings(t *testing.T) {
	f := newFixture(t, "true")
	p := NewPlugins(f.sessions.store, t.TempDir(), false)
	// newFixture turns luna-prompt-system off for echo tests; reset to verify default-on.
	if err := f.sessions.store.SetSetting(officialPluginPrefix+promptSystemCommand, ""); err != nil {
		t.Fatal(err)
	}

	list, err := p.OfficialPlugins()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 4 {
		t.Fatalf("expected 4 official plugins, got %d: %+v", len(list), list)
	}
	ids := []string{list[0].ID, list[1].ID, list[2].ID, list[3].ID}
	want := []string{"luna-prompt-system", "luna-visuals", "luna-browser", questionCommand}
	for i := range want {
		if ids[i] != want[i] || !list[i].Enabled {
			t.Fatalf("unexpected entry %d: %+v", i, list[i])
		}
	}
	if list[0].Level != "full" {
		t.Fatalf("expected default level full, got %q", list[0].Level)
	}

	if err := p.SetPromptSystemLevel("ULTRA"); err != nil {
		t.Fatal(err)
	}
	if lvl, err := p.PromptSystemLevel(); err != nil || lvl != "ultra" {
		t.Fatalf("expected ultra, got %q err=%v", lvl, err)
	}

	if err := p.SetOfficialEnabled("luna-visuals", false); err != nil {
		t.Fatal(err)
	}
	if got := f.sessions.withGuide("@luna-visuals revisar tela", "@luna-visuals revisar tela"); strings.Contains(got, "# Luna Visuals") {
		t.Fatal("disabled luna-visuals should not inject guide")
	}
	if err := p.SetOfficialEnabled("luna-visuals", true); err != nil {
		t.Fatal(err)
	}
	if got := f.sessions.withGuide("@luna-visuals revisar tela", "@luna-visuals revisar tela"); !strings.Contains(got, "# Luna Visuals") {
		t.Fatal("enabled luna-visuals should inject guide")
	}
	if err := p.SetOfficialEnabled("luna-plugin", false); err == nil {
		t.Fatal("luna-plugin must remain separate from the 4 official plugins")
	}
}
