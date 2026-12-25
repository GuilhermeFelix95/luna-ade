package agent

import (
	"errors"
	"strings"
	"testing"
)

type memorySettings map[string]string

func (m memorySettings) Setting(k string) (string, error) { return m[k], nil }
func (m memorySettings) SetSetting(k, v string) error     { m[k] = v; return nil }

type fakeVault struct {
	secrets     map[string]string
	unavailable bool
}

func (v *fakeVault) Set(id, key string) error {
	if v.unavailable {
		return errors.New("unavailable")
	}
	v.secrets[id] = key
	return nil
}
func (v *fakeVault) Get(id string) (string, error) {
	if v.unavailable {
		return "", errors.New("unavailable")
	}
	return v.secrets[id], nil
}
func (v *fakeVault) Delete(id string) error { delete(v.secrets, id); return nil }
func TestProviderSecretsNeverEnterSettingsAndTemporaryDoesNotPersist(t *testing.T) {
	db := memorySettings{}
	vault := &fakeVault{secrets: map[string]string{}, unavailable: true}
	p := NewProvidersWithVault(db, vault)
	saved, err := p.Save(ProviderConfig{Name: "test", Kind: "openai", Model: "example"}, "secret-value")
	if err != nil || saved.Credential != "temporary" {
		t.Fatalf("save=%+v err=%v", saved, err)
	}
	if strings.Contains(db[providerSetting], "secret-value") {
		t.Fatal("secret stored in database")
	}
	if _, err = p.Resolve(saved.ID); err != nil {
		t.Fatal(err)
	}
	after := NewProvidersWithVault(db, vault)
	list, err := after.List()
	if err != nil || len(list) != 1 || list[0].Credential != "missing" {
		t.Fatalf("list=%+v err=%v", list, err)
	}
	if _, err = after.Resolve(saved.ID); err == nil {
		t.Fatal("temporary secret persisted")
	}
}
func TestProviderVaultReplaceAndDelete(t *testing.T) {
	db := memorySettings{}
	vault := &fakeVault{secrets: map[string]string{}}
	p := NewProvidersWithVault(db, vault)
	saved, err := p.Save(ProviderConfig{Name: "test", Kind: "anthropic", Model: "example"}, "first-secret")
	if err != nil || saved.Credential != "stored" {
		t.Fatalf("save=%+v err=%v", saved, err)
	}
	if strings.Contains(db[providerSetting], "first-secret") {
		t.Fatal("secret in database")
	}
	saved, err = p.Save(saved, "second-secret")
	if err != nil {
		t.Fatal(err)
	}
	if len(vault.secrets) != 1 {
		t.Fatalf("old key retained: %d", len(vault.secrets))
	}
	if err = p.Delete(saved.ID); err != nil || len(vault.secrets) != 0 {
		t.Fatalf("delete=%v secrets=%d", err, len(vault.secrets))
	}
}

func (m memorySettings) NativeState(id, field string) (string, error) { return m[id+":"+field], nil }
func (m memorySettings) SetNativeState(id, field, v string) error     { m[id+":"+field] = v; return nil }
