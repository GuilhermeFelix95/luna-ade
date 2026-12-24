// Package secrets keeps the user's API key in the system keyring.
package secrets

import (
	"errors"

	"github.com/zalando/go-keyring"
)

const (
	service = "luna"
	account = "anthropic_api_key"
)

// Keyring is the system Secret Service.
type Keyring struct{}

// Get returns the key, or "" if none is stored.
func (Keyring) Get() (string, error) {
	key, err := keyring.Get(service, account)
	if errors.Is(err, keyring.ErrNotFound) {
		return "", nil
	}
	return key, err
}

// Set stores the key.
func (Keyring) Set(key string) error { return keyring.Set(service, account, key) }

// Delete removes the key; a missing key is fine.
func (Keyring) Delete() error {
	err := keyring.Delete(service, account)
	if errors.Is(err, keyring.ErrNotFound) {
		return nil
	}
	return err
}
