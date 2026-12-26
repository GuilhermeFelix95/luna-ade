package native

import (
	"strings"
	"sync"
	"unicode"

	"luna/internal/agent"
)

type planningGate struct {
	mu                       sync.Mutex
	active, auto, hasAskTool bool
	asked, ready             bool
}

func newPlanningGate(active, auto, hasAskTool bool, history []agent.Message, text string) *planningGate {
	g := &planningGate{active: active, auto: auto, hasAskTool: hasAskTool}
	if active && !auto && explicitPlanApproval(text) {
		for i := len(history) - 1; i >= 0; i-- {
			if history[i].Role == "tool" {
				continue
			}
			if history[i].Role == "assistant" && hasPlan(history[i].Text) {
				g.ready = true
				g.asked = true
			}
			break
		}
	}
	return g
}
func hasPlan(text string) bool {
	const fence = "```luna-plan-summary"
	start := strings.Index(text, fence)
	if start < 0 {
		return false
	}
	rest := text[start+len(fence):]
	return strings.Index(rest, "```") >= 0
}
func explicitPlanApproval(text string) bool {
	if before, _, ok := strings.Cut(text, "\n\nA mensagem acima usa `@luna-plan`"); ok {
		text = before
	}
	if before, _, ok := strings.Cut(text, "\n\n[Modo Planejamento ativo:"); ok {
		text = before
	}
	normalized := strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsSpace(r) {
			return unicode.ToLower(r)
		}
		return ' '
	}, text)), " ")
	switch normalized {
	case "sim", "sim pode", "aprovado", "aprovada", "confirmo", "pode implementar", "pode executar", "pode fazer", "pode prosseguir", "implemente", "implementar", "execute", "execute o plano", "implemente o plano", "sim pode implementar", "sim pode fazer", "sim pode executar", "aprovado pode implementar", "aprovada pode implementar", "pode fazer isso", "pode implementar o plano":
		return true
	}
	return false
}

// after stops the current turn after a plan if automatic implementation is off.
func (g *planningGate) after(m agent.Message) bool {
	if !g.active || !hasPlan(m.Text) {
		return false
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.hasAskTool && !g.asked && !g.ready {
		return !g.auto
	}
	if g.auto {
		g.ready = true
		return false
	}
	return true
}
func (g *planningGate) allow(call agent.Call, _ agent.Tool) (bool, string) {
	if !g.active {
		return true, ""
	}
	if call.Name == "ask_question" {
		g.mu.Lock()
		g.asked = true
		g.mu.Unlock()
		return true, ""
	}
	switch {
	case call.Name == "write_file", call.Name == "edit_file", call.Name == "run_command", strings.HasPrefix(call.Name, userToolPrefix), strings.HasPrefix(call.Name, "browser_"), strings.HasPrefix(call.Name, "plugin__"):
		g.mu.Lock()
		asked, ready := g.asked, g.ready
		g.mu.Unlock()
		if g.hasAskTool && !asked && !ready {
			return false, "Modo Planejamento: é obrigatório abrir o modal de perguntas chamando a ferramenta ask_question antes de alterar arquivos ou executar comandos."
		}
		if !ready {
			if !g.auto {
				return false, "Modo Planejamento: apresente o plano e aguarde o usuário responder exatamente ‘pode implementar’ antes de alterar arquivos ou executar comandos."
			}
			return false, "Modo Planejamento: apresente o plano completo antes de alterar arquivos ou executar comandos."
		}
	}
	return true, ""
}
