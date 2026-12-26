package services

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"

	"luna/internal/core"
	"luna/internal/drivers"
)

// planStepsReminder asks for the live list of steps the UI shows while a plan is
// implemented.
const planStepsReminder = "Ao começar a implementar um plano aprovado, publique as etapas com sua ferramenta de tarefas (TaskCreate/TaskUpdate, TodoWrite, todowrite ou update_plan; se não tiver nenhuma, use a ferramenta MCP `update_plan` de `luna-question`): uma etapa por passo, marque em andamento ao iniciar e concluída ao terminar, na hora."

const (
	questionCommand       = "luna-plan"
	questionLegacyAlias   = "luna-question"
	questionSession       = "question:"
	planAutoImplKey       = "plan_auto_implement"
	questionReminderMCP   = "[Modo Planejamento ativo: é OBRIGATÓRIO usar a ferramenta MCP `ask_question` para abrir o modal de perguntas antes de montar o plano ou implementar. Nunca faça perguntas em texto puro. " + planStepsReminder + "]"
	questionReminderBlock = "[Modo Planejamento ativo: é OBRIGATÓRIO emitir um bloco JSON ```luna-plan para abrir o modal de perguntas antes de montar o plano ou implementar. Nunca faça perguntas em texto puro. " + planStepsReminder + "]"
	// questionTold marks a conversation that was ordered to plan by the toggle, so
	// turning it off can take the order back: a resumed agent still remembers it.
	questionTold    = "question_told:"
	questionOffNote = "[Modo Planejamento desativado pelo usuário: as instruções anteriores sobre ele não valem mais. Não abra perguntas (ask_question ou bloco luna-plan) nem espere aprovação de plano; atenda o pedido direto.]"
	// autoStepsKey is on while the user wants the floating card of steps.
	autoStepsKey      = "auto_steps"
	autoStepsReminder = "[Card de etapas ativo: em tarefas com vários passos, publique as etapas com sua ferramenta de tarefas (TaskCreate/TaskUpdate, TodoWrite, todowrite ou update_plan) e atualize cada uma ao avançar. Em pedidos simples, ou sem essa ferramenta, não publique nada.]"
)

//go:embed question-guide.md
var questionGuide string

// effectiveQuestionGuide appends the auto-implement or wait-for-confirm closing rule.
func (s *Sessions) effectiveQuestionGuide() string {
	value, err := s.store.Setting(planAutoImplKey)
	if err == nil && value == "off" {
		return questionGuide + "\n\n## Regra após montar o plano\n\n- Mostre o plano dentro de um bloco ```` ```luna-plan-summary ```` e **PARE** aguardando confirmação explícita do usuário antes de alterar qualquer arquivo."
	}
	return questionGuide + "\n\n## Regra após montar o plano\n\n- Mostre o plano dentro de um bloco ```` ```luna-plan-summary ```` e **comece a implementar imediatamente**, sem pedir confirmação extra."
}

// effectiveQuestionGuideFallback is used when an ACP agent does not support
// HTTP MCP servers, instructing it to use the ```luna-plan JSON block fallback.
func (s *Sessions) effectiveQuestionGuideFallback() string {
	return s.effectiveQuestionGuide() + "\n\n**Nota:** Este agente não suporta o servidor MCP `luna-question` (`ask_question` indisponível). Use **sempre** o bloco JSON ```` ```luna-plan ```` para apresentar as perguntas interativas."
}

var (
	errQuestionMissing  = errors.New("pergunta não encontrada ou já respondida")
	errQuestionDisabled = errors.New("ask_question desativado: só pode ser usado com o modo Planejamento ativado ou via @luna-plan / /luna-plan")
)

type questionReply struct {
	answers   []string
	cancelled bool
}

// questionServer is a loopback-only HTTP MCP server exposing ask_question.
type questionServer struct {
	http *mcpHTTPServer

	seq     atomic.Uint64
	mu      sync.Mutex
	waiters map[string]chan questionReply
	ask     func(ctx context.Context, sessionID, requestID string, questions []core.Question) ([]string, bool, error)
	plan    func(sessionID string, steps []core.PlanEntry) error
}

func newQuestionServer(
	ask func(ctx context.Context, sessionID, requestID string, questions []core.Question) ([]string, bool, error),
	plan func(sessionID string, steps []core.PlanEntry) error,
) (*questionServer, error) {
	qs := &questionServer{
		waiters: map[string]chan questionReply{},
		ask:     ask,
		plan:    plan,
	}
	srv, err := newMCPHTTPServer(qs.dispatch)
	if err != nil {
		return nil, err
	}
	qs.http = srv
	return qs, nil
}

func (q *questionServer) sessionURL(sessionID string) string {
	return q.http.url(sessionID)
}

func (q *questionServer) close() {
	q.mu.Lock()
	for id, ch := range q.waiters {
		close(ch)
		delete(q.waiters, id)
	}
	q.mu.Unlock()
	q.http.close()
}

func (q *questionServer) register(requestID string) chan questionReply {
	ch := make(chan questionReply, 1)
	q.mu.Lock()
	q.waiters[requestID] = ch
	q.mu.Unlock()
	return ch
}

func (q *questionServer) resolve(requestID string, reply questionReply) bool {
	q.mu.Lock()
	ch, ok := q.waiters[requestID]
	if ok {
		delete(q.waiters, requestID)
	}
	q.mu.Unlock()
	if !ok {
		return false
	}
	ch <- reply
	close(ch)
	return true
}

func (q *questionServer) cancel(requestID string) {
	q.resolve(requestID, questionReply{cancelled: true})
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func (q *questionServer) dispatch(w http.ResponseWriter, r *http.Request, sessionID string, req rpcRequest) {
	switch req.Method {
	case "initialize":
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": "2025-06-18",
				"capabilities":    map[string]any{"tools": map[string]any{}},
				"serverInfo":      map[string]any{"name": "luna-question", "version": "1"},
			},
		})
	case "tools/list":
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"tools": []map[string]any{askQuestionToolSchema(), updatePlanToolSchema()},
			},
		})
	case "tools/call":
		q.handleCall(w, r, sessionID, req)
	default:
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32601, Message: "method not found"},
		})
	}
}

func askQuestionToolSchema() map[string]any {
	return map[string]any{
		"name":        "ask_question",
		"description": "Faz uma rodada de perguntas estruturadas ao usuário usando o seletor interativo da Luna e retorna as respostas escolhidas.",
		"inputSchema": map[string]any{
			"type": "object",
			"properties": map[string]any{
				"questions": map[string]any{
					"type": "array",
					"items": map[string]any{
						"type": "object",
						"properties": map[string]any{
							"question":        map[string]any{"type": "string"},
							"options":         map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
							"is_multi_select": map[string]any{"type": "boolean"},
						},
						"required": []string{"question", "options"},
					},
				},
			},
			"required": []string{"questions"},
		},
	}
}

func updatePlanToolSchema() map[string]any {
	return map[string]any{
		"name":        "update_plan",
		"description": "Mostra ao usuário, ao vivo, as etapas do plano que você está implementando. Envie sempre a lista inteira: marque a etapa como in_progress ao começar e completed ao terminar.",
		"inputSchema": map[string]any{
			"type": "object",
			"properties": map[string]any{
				"steps": map[string]any{
					"type": "array",
					"items": map[string]any{
						"type": "object",
						"properties": map[string]any{
							"content": map[string]any{"type": "string"},
							"status":  map[string]any{"type": "string", "enum": []string{"pending", "in_progress", "completed"}},
						},
						"required": []string{"content", "status"},
					},
				},
			},
			"required": []string{"steps"},
		},
	}
}

// publishPlan puts the steps sent over MCP in the conversation, as the agent's
// own task tool would.
func (s *Sessions) publishPlan(sessionID string, steps []core.PlanEntry) error {
	c := s.chat(sessionID)
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.question == "" {
		return errQuestionDisabled
	}
	s.apply(sessionID, c, drivers.Plan{Entries: steps})
	return nil
}

func (q *questionServer) handleCall(w http.ResponseWriter, r *http.Request, sessionID string, req rpcRequest) {
	var params struct {
		Name      string `json:"name"`
		Arguments struct {
			Questions []struct {
				Question      string   `json:"question"`
				Options       []string `json:"options"`
				IsMultiSelect bool     `json:"is_multi_select"`
			} `json:"questions"`
			Steps []core.PlanEntry `json:"steps"`
		} `json:"arguments"`
	}
	err := json.Unmarshal(req.Params, &params)
	if err == nil && params.Name == "update_plan" {
		text := "ok"
		failed := core.CheckSteps(params.Arguments.Steps)
		if failed == nil {
			failed = q.plan(sessionID, params.Arguments.Steps)
		}
		if failed != nil {
			text = failed.Error()
		}
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"content": []map[string]any{{"type": "text", "text": text}},
				"isError": failed != nil,
			},
		})
		return
	}
	if err != nil || params.Name != "ask_question" {
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32602, Message: "invalid tool call"},
		})
		return
	}
	if len(params.Arguments.Questions) == 0 {
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"content": []map[string]any{{"type": "text", "text": "nenhuma pergunta enviada"}},
				"isError": true,
			},
		})
		return
	}
	questions := make([]core.Question, 0, len(params.Arguments.Questions))
	for _, item := range params.Arguments.Questions {
		questions = append(questions, core.Question{
			Question:      item.Question,
			Options:       item.Options,
			IsMultiSelect: item.IsMultiSelect,
		})
	}
	requestID := fmt.Sprintf("q-%d", q.seq.Add(1))
	answers, cancelled, err := q.ask(r.Context(), sessionID, requestID, questions)
	if err != nil {
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"content": []map[string]any{{"type": "text", "text": err.Error()}},
				"isError": true,
			},
		})
		return
	}
	text := formatQuestionAnswers(questions, answers, cancelled)
	writeRPC(w, rpcResponse{
		JSONRPC: "2.0",
		ID:      req.ID,
		Result: map[string]any{
			"content": []map[string]any{{"type": "text", "text": text}},
			"isError": cancelled,
		},
	})
}

func formatQuestionAnswers(questions []core.Question, answers []string, cancelled bool) string {
	if cancelled {
		return "O usuário cancelou esta rodada de perguntas."
	}
	var b strings.Builder
	for i := range questions {
		ans := ""
		if i < len(answers) {
			ans = answers[i]
		}
		if i > 0 {
			b.WriteByte('\n')
		}
		fmt.Fprintf(&b, "Q%d: %s", i+1, ans)
	}
	return b.String()
}

func writeRPC(w http.ResponseWriter, resp rpcResponse) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// ensureQuestionServer starts the shared loopback MCP server on first use.
func (s *Sessions) ensureQuestionServer() (*questionServer, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.questions != nil {
		return s.questions, nil
	}
	qs, err := newQuestionServer(s.askQuestion, s.publishPlan)
	if err != nil {
		return nil, err
	}
	s.questions = qs
	return qs, nil
}

// questionFor returns the session's ask_question MCP URL when @luna-question is
// requested or already active for this session.
func (s *Sessions) questionFor(id string, m core.Message) (string, error) {
	on, err := s.QuestionOn(id)
	if err != nil || (!on && !mentions(m.Text, questionCommand) && !mentions(m.Text, questionLegacyAlias)) {
		return "", err
	}
	qs, err := s.ensureQuestionServer()
	if err != nil {
		return "", err
	}
	return qs.sessionURL(id), nil
}

// QuestionOn says the session has @luna-question enabled for every message.
func (s *Sessions) QuestionOn(id string) (bool, error) {
	value, err := s.store.Setting(questionSession + id)
	return value == "on", err
}

// SetQuestionOn enables or disables @luna-question for every message in the session.
func (s *Sessions) SetQuestionOn(id string, on bool) error {
	value := ""
	if on {
		value = "on"
	}
	return s.store.SetSetting(questionSession+id, value)
}

func (s *Sessions) askQuestion(ctx context.Context, sessionID, requestID string, questions []core.Question) ([]string, bool, error) {
	c := s.chat(sessionID)
	c.mu.Lock()
	allowed := c.question != ""
	c.mu.Unlock()
	if !allowed {
		return nil, false, errQuestionDisabled
	}
	s.mu.Lock()
	qs := s.questions
	s.mu.Unlock()
	if qs == nil {
		return nil, true, nil
	}
	ch := qs.register(requestID)

	c.mu.Lock()
	s.flush(sessionID, c)
	item := c.add(core.Item{
		Type:      core.ItemQuestion,
		RequestID: requestID,
		Questions: questions,
	})
	c.pending[requestID] = item
	s.save(sessionID, item)
	s.setStatus(sessionID, core.StatusWaiting, 0)
	s.notice(sessionID, NoticeAsk)
	c.mu.Unlock()

	select {
	case reply, ok := <-ch:
		if !ok || reply.cancelled {
			return nil, true, nil
		}
		return reply.answers, false, nil
	case <-ctx.Done():
		// Keep the question item visible so the user can still answer after a
		// client-side MCP timeout; AnswerQuestion will forward the reply as a
		// follow-up message if the waiter is already gone.
		qs.cancel(requestID)
		return nil, true, nil
	}
}

// AnswerQuestion resolves a pending ask_question item and unblocks the agent.
// If the MCP caller already timed out, the formatted answers are sent as a
// follow-up user message so the conversation can continue seamlessly.
func (s *Sessions) AnswerQuestion(id, requestID string, answers []string) error {
	c := s.chat(id)
	c.mu.Lock()
	item := c.pending[requestID]
	if item == nil || item.Type != core.ItemQuestion {
		c.mu.Unlock()
		return errQuestionMissing
	}
	encoded, err := json.Marshal(answers)
	if err != nil {
		c.mu.Unlock()
		return err
	}
	questions := item.Questions
	item.Resolved = true
	item.Answer = string(encoded)
	s.save(id, item)
	delete(c.pending, requestID)
	if len(c.pending) == 0 && c.busy {
		s.setStatus(id, core.StatusRunning, 0)
	}
	c.mu.Unlock()
	s.mu.Lock()
	qs := s.questions
	s.mu.Unlock()

	if qs != nil && qs.resolve(requestID, questionReply{answers: answers}) {
		return nil
	}
	reply := formatQuestionAnswers(questions, answers, false)
	if reply != "" {
		go func() { _ = s.Prompt(id, reply) }()
	}
	return nil
}
