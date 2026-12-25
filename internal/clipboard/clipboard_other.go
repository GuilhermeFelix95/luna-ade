//go:build !linux

package clipboard

// Read finds nothing: WebView2 and WKWebView give a pasted picture to the page.
func Read(func(func())) Content { return Content{} }
