package agent

import (
	"errors"
	"fmt"
	"net/http"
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

var (
	// ErrTruncated is a response cut at the output limit of the model.
	ErrTruncated = errors.New("a resposta foi cortada no limite de saída do modelo")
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
