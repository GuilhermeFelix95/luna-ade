package app

import (
	"net/http"
	"strings"

	"luna/internal/services"
)

const imagePrefix = "/session-images/"

// ServeImages serves the pictures the agents sent, kept under dir.
func ServeImages(dir func() string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			name, ok := strings.CutPrefix(r.URL.Path, imagePrefix)
			if !ok {
				next.ServeHTTP(w, r)
				return
			}
			data, ok := services.ReadImage(dir(), name)
			if !ok {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", http.DetectContentType(data))
			w.Header().Set("X-Content-Type-Options", "nosniff")
			_, _ = w.Write(data)
		})
	}
}
