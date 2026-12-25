package native

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"unicode/utf8"

	"luna/internal/agent"
	"luna/internal/drivers"
)

const maxAttachmentBytes = 10 << 20

func attachments(ctx context.Context, files []drivers.File) ([]agent.Image, string, error) {
	images := []agent.Image{}
	var text strings.Builder
	for _, file := range files {
		if err := ctx.Err(); err != nil {
			return nil, "", err
		}
		f, err := os.Open(file.Path)
		if err != nil {
			return nil, "", errors.New("não foi possível abrir o anexo")
		}
		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() {
			_ = f.Close()
			return nil, "", errors.New("anexo inválido")
		}
		data, err := io.ReadAll(io.LimitReader(f, maxAttachmentBytes+1))
		_ = f.Close()
		if err != nil || len(data) > maxAttachmentBytes {
			return nil, "", errors.New("não foi possível ler o anexo ou ele é grande demais")
		}
		if file.Mime != "" {
			mime := http.DetectContentType(data)
			switch mime {
			case "image/png", "image/jpeg", "image/gif", "image/webp":
			default:
				return nil, "", errors.New("formato de imagem não suportado")
			}
			images = append(images, agent.Image{Mark: file.Mark, Mime: mime, Data: data, Path: file.Path})
			continue
		}
		if !utf8.Valid(data) || strings.ContainsRune(string(data), '\x00') {
			return nil, "", errors.New("este tipo de anexo ainda não é suportado pelo agente Luna")
		}
		fmt.Fprintf(&text, "\n\nConteúdo do anexo [%s] (%s):\n%s", file.Mark, file.Name, string(data))
	}
	return images, text.String(), nil
}
