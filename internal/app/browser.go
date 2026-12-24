package app

import "luna/internal/services"

// Browser is bound to the frontend: the Settings of @luna-browser.
type Browser struct{ browser *services.Browser }

// NewBrowser binds the browser.
func NewBrowser(browser *services.Browser) *Browser { return &Browser{browser} }

// Status tells what is installed and where it answers.
func (b *Browser) Status() (services.BrowserStatus, error) { return b.browser.Status() }

// SetAddress overrides the browser's address.
func (b *Browser) SetAddress(address string) error { return b.browser.SetAddress(address) }

// Open opens the browser.
func (b *Browser) Open() error { return b.browser.Launch() }
