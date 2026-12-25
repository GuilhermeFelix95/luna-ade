package acp

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/drivers"
)

// Limits of what one tool call keeps (specs/ui.md).
const (
	maxToolText = 8 << 10
	maxImage    = 10 << 20
	maxImages   = 4
)

// toolInput is what the tool was asked, or "" when the input only names the call.
func toolInput(raw any) string {
	if raw == nil {
		return ""
	}
	if fields, ok := raw.(map[string]any); ok && len(fields) == 1 && fields["id"] != nil {
		return ""
	}
	data, err := json.Marshal(raw)
	if err != nil || string(data) == "null" { // absent in an update
		return ""
	}
	if _, ok := raw.(map[string]any); !ok {
		var fields map[string]any
		if json.Unmarshal(data, &fields) == nil && len(fields) == 1 && fields["id"] != nil {
			return ""
		}
	}
	return clip(describe(data))
}

// toolResult is the text and the pictures that came back. Only what the agent
// sends is used: no path or address it names is opened.
func toolResult(content []sdk.ToolCallContent, raw any) (string, []drivers.Image) {
	var text []string
	var images []drivers.Image
	for _, c := range content {
		switch {
		case c.Diff != nil:
			text = append(text, "Alterou "+c.Diff.Path)
		case c.Content == nil:
		case c.Content.Content.Text != nil:
			text = append(text, c.Content.Content.Text.Text)
		case c.Content.Content.Image != nil && len(images) < maxImages:
			if img, ok := picture(c.Content.Content.Image.Data); ok {
				images = append(images, img)
			}
		}
	}
	if len(text) == 0 {
		text = append(text, rawText(raw))
	}
	return clip(strings.Join(text, "\n")), images
}

// rawText reads a command's output where some adapters leave it. The rest of a
// raw output is not shown: it may be a whole file or an encoded picture.
func rawText(raw any) string {
	if raw == nil {
		return ""
	}
	switch v := raw.(type) {
	case string:
		return v
	case map[string]any:
		for _, key := range []string{"formatted_output", "aggregatedOutput", "output", "stdout"} {
			if s, ok := v[key].(string); ok {
				return s
			}
		}
		return ""
	}
	data, err := json.Marshal(raw)
	if err != nil || string(data) == "null" {
		return ""
	}
	var s string
	if json.Unmarshal(data, &s) == nil && s != "" {
		return s
	}
	var fields map[string]any
	if json.Unmarshal(data, &fields) == nil {
		for _, key := range []string{"formatted_output", "aggregatedOutput", "output", "stdout"} {
			if s, ok := fields[key].(string); ok {
				return s
			}
		}
	}
	return ""
}

// picture decodes an image, taking its type from the bytes and not from the agent.
func picture(data string) (drivers.Image, bool) {
	if base64.StdEncoding.DecodedLen(len(data)) > maxImage {
		return drivers.Image{}, false
	}
	bytes, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return drivers.Image{}, false
	}
	switch mime := http.DetectContentType(bytes); mime {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		return drivers.Image{Mime: mime, Data: bytes}, true
	}
	return drivers.Image{}, false
}

func clip(text string) string {
	if len(text) <= maxToolText {
		return text
	}
	cut := maxToolText
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut] + "\n… (cortado)"
}
