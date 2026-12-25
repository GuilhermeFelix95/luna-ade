// Package clipboard reads what the webview does not give to the page.
package clipboard

// Content is what the clipboard holds besides text: files, or else an image.
type Content struct {
	Files []string
	PNG   []byte
}
