// Package services holds Luna's use cases. It does not depend on the UI.
package services

import (
	"crypto/rand"
	"encoding/hex"
	"time"
)

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b) // never fails on Linux
	return hex.EncodeToString(b)
}

func now() int64 { return time.Now().Unix() }
