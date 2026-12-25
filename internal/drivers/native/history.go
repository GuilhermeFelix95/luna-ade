package native

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"luna/internal/agent"
)

const historyLimit = 32 << 20

func saveHistory(store agent.SessionStore, sessionID string, messages []agent.Message) error {
	if store == nil || sessionID == "" {
		return nil
	}
	data, err := json.Marshal(messages)
	if err != nil {
		return errors.New("não foi possível guardar a conversa do agente")
	}
	if len(data) > historyLimit {
		return errors.New("histórico do agente excedeu o limite de armazenamento")
	}
	if err = store.SetNativeState(sessionID, "history", string(data)); err != nil {
		return errors.New("não foi possível guardar a conversa do agente")
	}
	return nil
}
func loadHistory(store agent.SessionStore, sessionID, ref, attachmentDir string) ([]agent.Message, bool, error) {
	if store == nil || sessionID == "" || ref != "native:"+sessionID {
		return nil, false, nil
	}
	raw, err := store.NativeState(sessionID, "history")
	if err != nil {
		return nil, false, err
	}
	if raw == "" {
		return nil, false, nil
	}
	if len(raw) > historyLimit {
		return nil, false, errors.New("histórico do agente é grande demais")
	}
	var history []agent.Message
	if err = json.Unmarshal([]byte(raw), &history); err != nil {
		return nil, false, errors.New("histórico do agente inválido")
	}
	history = repairHistory(history)
	var root *os.Root
	defer func() {
		if root != nil {
			_ = root.Close()
		}
	}()
	for i := range history {
		if len(history[i].Images) == 0 {
			continue
		}
		kept := make([]agent.Image, 0, len(history[i].Images))
		missing := 0
		for j := range history[i].Images {
			image := history[i].Images[j]
			if attachmentDir == "" || image.Path == "" {
				missing++
				continue
			}
			rel, err := filepath.Rel(attachmentDir, image.Path)
			if err != nil || !filepath.IsLocal(rel) {
				return nil, false, errors.New("caminho de imagem anterior inválido")
			}
			if root == nil {
				root, err = os.OpenRoot(attachmentDir)
				if err != nil {
					missing++
					continue
				}
			}
			f, err := root.Open(rel)
			if err != nil {
				missing++
				continue
			}
			info, err := f.Stat()
			if err != nil || !info.Mode().IsRegular() {
				_ = f.Close()
				missing++
				continue
			}
			data, err := io.ReadAll(io.LimitReader(f, maxAttachmentBytes+1))
			_ = f.Close()
			if err != nil || len(data) > maxAttachmentBytes || http.DetectContentType(data) != image.Mime {
				missing++
				continue
			}
			image.Data = data
			kept = append(kept, image)
		}
		history[i].Images = kept
		if missing > 0 {
			note := "[imagem anterior indisponível]"
			if history[i].Text == "" {
				history[i].Text = note
			} else {
				history[i].Text += "\n" + note
			}
		}
	}
	return history, true, nil
}

// repairHistory marks calls interrupted by cancellation or shutdown as unknown.
// It never retries them: they may already have had side effects.
func repairHistory(messages []agent.Message) []agent.Message {
	out := make([]agent.Message, 0, len(messages))
	for i := 0; i < len(messages); i++ {
		m := messages[i]
		out = append(out, m)
		if m.Role != "assistant" || len(m.Calls) == 0 {
			continue
		}
		done := map[string]bool{}
		j := i + 1
		for j < len(messages) && messages[j].Role == "tool" {
			out = append(out, messages[j])
			done[messages[j].CallID] = true
			j++
		}
		for _, call := range m.Calls {
			if !done[call.ID] {
				out = append(out, agent.Message{Role: "tool", CallID: call.ID, Text: "A execução foi interrompida; o resultado é desconhecido. Verifique o estado antes de tentar novamente."})
			}
		}
		i = j - 1
	}
	return out
}
