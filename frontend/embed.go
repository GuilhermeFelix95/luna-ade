// Package frontend embeds the built UI.
package frontend

import "embed"

// Assets holds the output of `npm run build`.
//
//go:embed all:dist
var Assets embed.FS
