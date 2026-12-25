package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strings"
	"time"
)

// Used only when the API does not say what a model can do.
var notForTools = []string{"embed", "tts", "whisper", "dall-e", "image", "audio", "realtime", "moderation", "transcribe", "search", "sora", "davinci", "babbage", "rerank", "video"}

// ModelInfo is what the API says about one model.
type ModelInfo struct {
	ID        string
	Efforts   []string // reasoning levels it accepts, if the API says
	MaxOutput int      // largest answer, 0 when unknown

	ContextWindow int // 0 when unknown
}

type listedModel struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"` // Google
	Methods    []string `json:"supportedGenerationMethods"`
	Parameters []string `json:"supported_parameters"`
	Efforts    []string `json:"reasoning_efforts"`
	MaxOutput  int      `json:"max_output_tokens"`
	MaxTokens  int      `json:"max_tokens"` // Anthropic
	Window     int      `json:"context_length"`
	MaxInput   int      `json:"max_input_tokens"` // Anthropic
	InputLimit int      `json:"inputTokenLimit"`  // Google
	Output     struct {
		Modalities []string `json:"output_modalities"`
	} `json:"architecture"`
}

// usable keeps the models that write text and call tools.
func (m listedModel) usable(kind string) (string, bool) {
	id := m.ID
	if kind == "google" {
		id = strings.TrimPrefix(m.Name, "models/")
		if !slices.Contains(m.Methods, "generateContent") {
			return "", false
		}
	}
	if id == "" || len(id) > 256 {
		return "", false
	}
	if len(m.Output.Modalities) > 0 && !slices.Contains(m.Output.Modalities, "text") {
		return "", false
	}
	if len(m.Parameters) > 0 {
		return id, slices.Contains(m.Parameters, "tools")
	}
	if kind == "anthropic" {
		return id, true
	}
	lower := strings.ToLower(id)
	for _, word := range notForTools {
		if strings.Contains(lower, word) {
			return "", false
		}
	}
	return id, true
}

// ListModels asks a provider which models the key can use. It costs nothing.
// allowInsecure is for the evaluation binary only (see ValidateEndpoint).
func ListModels(ctx context.Context, kind, base, key string, allowInsecure bool) ([]ModelInfo, error) {
	return listModels(ctx, kind, base, key, nil, allowInsecure)
}

// listModels asks the provider which models the key can use. It costs nothing.
func listModels(ctx context.Context, kind, base, key string, client *http.Client, allowInsecure bool) ([]ModelInfo, error) {
	if base == "" {
		switch kind {
		case "openai":
			base = "https://api.openai.com/v1"
		case "openai-codex":
			base = CodexBaseURL
		case "anthropic":
			base = "https://api.anthropic.com/v1"
		case "google":
			base = "https://generativelanguage.googleapis.com/v1beta"
		case "opencode-zen":
			base = OpenCodeZenBaseURL
		case "opencode-go":
			base = OpenCodeGoBaseURL
		}
	}
	if err := validateEndpoint(base, allowInsecure); err != nil {
		return nil, err
	}
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	query := url.Values{}
	switch kind {
	case "anthropic":
		query.Set("limit", "1000")
	case "google":
		query.Set("pageSize", "1000")
	}
	var models []ModelInfo
	for page := 0; page < 10; page++ {
		address := strings.TrimRight(base, "/") + "/models"
		if len(query) > 0 {
			address += "?" + query.Encode()
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
		if err != nil {
			return nil, errors.New("agent: invalid endpoint")
		}
		switch {
		case kind == "anthropic":
			req.Header.Set("x-api-key", key)
			req.Header.Set("anthropic-version", "2023-06-01")
		case kind == "google":
			req.Header.Set("x-goog-api-key", key)
		case key != "":
			req.Header.Set("Authorization", "Bearer "+key)
		}
		res, err := client.Do(req)
		if err != nil {
			return nil, errors.New("agent: não foi possível listar os modelos")
		}
		var body struct {
			Data    []listedModel `json:"data"`
			Models  []listedModel `json:"models"`
			HasMore bool          `json:"has_more"`
			LastID  string        `json:"last_id"`
			Next    string        `json:"nextPageToken"`
		}
		if res.StatusCode != http.StatusOK {
			_ = res.Body.Close()
			return nil, providerStatus(res.StatusCode)
		}
		err = json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&body)
		_ = res.Body.Close()
		if err != nil {
			return nil, errors.New("agent: lista de modelos inválida")
		}
		for _, model := range append(body.Data, body.Models...) {
			if id, ok := model.usable(kind); ok {
				models = append(models, ModelInfo{ID: id, Efforts: model.Efforts, MaxOutput: max(model.MaxOutput, model.MaxTokens), ContextWindow: max(model.Window, model.MaxInput, model.InputLimit)})
			}
		}
		if kind == "google" && body.Next != "" {
			query.Set("pageToken", body.Next)
		} else if kind == "anthropic" && body.HasMore && body.LastID != "" {
			query.Set("after_id", body.LastID)
		} else {
			break
		}
	}
	sort.Slice(models, func(i, j int) bool { return models[i].ID < models[j].ID })
	return slices.CompactFunc(models, func(a, b ModelInfo) bool { return a.ID == b.ID }), nil
}
