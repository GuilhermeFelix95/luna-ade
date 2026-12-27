package services

import (
	"strings"
	"testing"
)

func TestOfficialPluginsCatalogAndSettings(t *testing.T) {
	f := newFixture(t, "true")
	p := NewPlugins(f.sessions.store, t.TempDir(), false)
	// They arrive off: turn the four on to test what each does.
	for _, o := range officialCatalog {
		if err := p.SetOfficialEnabled(o.ID, true); err != nil {
			t.Fatal(err)
		}
	}
	if got := f.sessions.withGuide("oi", "oi"); got != "oi\n\n"+visualsGuide {
		t.Fatal("expected automatic Visuals guide")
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

	if err := p.SetOfficialEnabled("luna-visuals", false); err != nil {
		t.Fatal(err)
	}
	if got := f.sessions.withGuide("revisar tela", "revisar tela"); strings.Contains(got, "# Luna Visuals") {
		t.Fatal("disabled luna-visuals must not be added on its own")
	}
	if got := f.sessions.withGuide("@luna-visuals revisar tela", "@luna-visuals revisar tela"); !strings.Contains(got, "# Luna Visuals") {
		t.Fatal("@luna-visuals asks by name and works while disabled")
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
