package agent

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"time"
)

// providerStatus deliberately excludes response bodies, which may contain
// provider data or credentials.
func providerStatus(status int) error {
	switch status {
	case http.StatusUnauthorized:
		return errors.New("o provedor recusou a chave de API; confira as configurações")
	case http.StatusForbidden:
		return errors.New("o provedor negou acesso ao modelo; confira a conta e as permissões")
	case http.StatusTooManyRequests:
		return errors.New("o provedor atingiu um limite de uso ou de requisições; confira sua cota e tente novamente")
	case http.StatusPaymentRequired:
		return errors.New("o provedor exige pagamento ou saldo; confira sua conta")
	default:
		return fmt.Errorf("o provedor retornou HTTP %d", status)
	}
}

// requestTimeout covers the whole answer: long reasoning takes minutes. The
// user can cancel at any moment.
const requestTimeout = 10 * time.Minute

// maxOutputTokens caps one answer, whatever more the model allows.
const maxOutputTokens = 32768

// ErrThrashing stops a run that rereads what each summary makes it forget.
var ErrThrashing = errors.New("agent: o teto de contexto é pequeno demais para esta tarefa: o agente passou a reler o que já tinha lido. Aumente-o com @auto-compact-luna")

var (
	// ErrTruncated is a response cut at the output limit of the model.
	ErrTruncated = errors.New("a resposta foi cortada no limite de saída do modelo")
	// ErrContextFull is a request larger than the model holds.
	ErrContextFull = errors.New("a conversa ficou maior do que o modelo aceita")
	// ErrDropped is a response the provider ended without saying why.
	ErrDropped = errors.New("o provedor encerrou a resposta antes do fim")
)

// stopError explains a stop reason that left the response unusable.
func stopError(reason string) error {
	switch reason {
	case "":
		return ErrDropped
	case "length", "max_tokens", "MAX_TOKENS":
		return ErrTruncated
	}
	return fmt.Errorf("o provedor interrompeu a resposta (%.40s)", reason)
}

var contextFull = regexp.MustCompile(`(?i)context_length_exceeded|context (length|window)|maximum context|prompt is too long|input token count|too many (input )?tokens|request_too_large`)

// refusal explains a failed request without repeating what the provider wrote.
func refusal(res *http.Response) error {
	if res.StatusCode == http.StatusRequestEntityTooLarge {
		return ErrContextFull
	}
	if res.StatusCode == http.StatusBadRequest {
		body, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
		if contextFull.Match(body) {
			return ErrContextFull
		}
	}
	return providerStatus(res.StatusCode)
}

// badCall is a tool call the model wrote wrong. It carries no argument content.
type badCall struct{ detail string }

func (e *badCall) Error() string {
	return "o modelo enviou uma chamada de ferramenta inválida: " + e.detail
}
