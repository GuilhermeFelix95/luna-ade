package acp

import (
	"encoding/base64"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/drivers"
)

// promptBlocks cuts the message after each mark and puts the file there. A
// picture goes as one when the agent takes pictures; otherwise, and for any
// other file, the agent gets a link to the copy.
func promptBlocks(text string, files []drivers.File, seesImages bool) []sdk.ContentBlock {
	var blocks []sdk.ContentBlock
	for {
		at, next := -1, drivers.File{}
		for _, f := range files {
			mark := "[" + f.Mark + "]"
			if i := strings.Index(text, mark); i >= 0 && (at < 0 || i+len(mark) < at) {
				at, next = i+len(mark), f
			}
		}
		if at < 0 {
			break
		}
		blocks = append(blocks, sdk.TextBlock(text[:at]), fileBlock(next, seesImages))
		text = text[at:]
		files = without(files, next.Mark)
	}
	if text != "" || len(blocks) == 0 {
		blocks = append(blocks, sdk.TextBlock(text))
	}
	return blocks
}

func fileBlock(f drivers.File, seesImages bool) sdk.ContentBlock {
	if f.Mime != "" && seesImages {
		if data, err := os.ReadFile(f.Path); err == nil {
			return sdk.ImageBlock(base64.StdEncoding.EncodeToString(data), f.Mime)
		}
	}
	slashed := filepath.ToSlash(f.Path)
	if filepath.VolumeName(f.Path) != "" {
		slashed = "/" + slashed // file:///C:/folder/file
	}
	link := url.URL{Scheme: "file", Path: slashed}
	return sdk.ResourceLinkBlock(f.Name, link.String())
}

func without(files []drivers.File, mark string) []drivers.File {
	var rest []drivers.File
	for _, f := range files {
		if f.Mark != mark {
			rest = append(rest, f)
		}
	}
	return rest
}
