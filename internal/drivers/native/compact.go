package native

import (
	"errors"
	"regexp"
	"strconv"
	"strings"

	"luna/internal/agent"
	"luna/internal/core"
)

const (
	compactCommand = "@compactar"
	limitCommand   = "@auto-compact-luna"
)

var lunaCommands = []core.Command{
	{Name: "compactar", Description: "Resume a conversa agora para liberar contexto", Call: compactCommand},
	{Name: "auto-compact-luna", Description: "Define quando resumir nesta sessão, ex.: 100k (auto: padrão)", Call: limitCommand},
}

var commandLine = regexp.MustCompile(`^(@compactar|@auto-compact-luna)(?:[ \t]+(\S+))?$`)

// command finds a Luna command in a message; guides Luna appends are ignored.
func command(text string) (name, value string, ok bool) {
	first, _, _ := strings.Cut(strings.TrimSpace(text), "\n")
	m := commandLine.FindStringSubmatch(strings.TrimSpace(first))
	if m == nil {
		return "", "", false
	}
	return m[1], m[2], true
}

// rest is what was asked after the command's line, without Luna's own guide.
func rest(text string) string {
	_, after, _ := strings.Cut(strings.TrimSpace(text), "\n")
	after = strings.TrimSpace(after)
	if strings.HasPrefix(after, "A mensagem acima usa") || strings.HasPrefix(after, "[Modo Planejamento ativo:") {
		return ""
	}
	return after
}

// tokens reads "100000", "100k" or "1m"; "auto" and "0" are zero.
func tokens(value string) (int, error) {
	value = strings.ToLower(value)
	if value == "auto" || value == "0" {
		return 0, nil
	}
	unit := 1
	if rest, ok := strings.CutSuffix(value, "k"); ok {
		value, unit = rest, 1_000
	} else if rest, ok := strings.CutSuffix(value, "m"); ok {
		value, unit = rest, 1_000_000
	}
	n, err := strconv.Atoi(value)
	if err != nil || n <= 0 || n > 100_000_000/unit || n*unit < agent.MinCompactAt {
		return 0, errors.New("use um número de tokens a partir de 32000 (ex.: 100k) ou auto")
	}
	return n * unit, nil
}
