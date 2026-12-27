// Package agent contains the provider-independent primitives of Luna's agent.
package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
)

// DefaultSystemPrompt is the system prompt the native driver uses for a new conversation.
const DefaultSystemPrompt = "Você é o agente da Luna. Trabalhe no projeto usando as ferramentas disponíveis, verifique suas alterações e siga as instruções do usuário. Peça aprovação para alterações e comandos quando solicitado. A pasta da sessão é o diretório de trabalho; comandos não são isolados. Responda em português quando o usuário escrever em português."

// Message represents a message exchanged with a model.
type Message struct {
	Role   string
	Text   string
	Calls  []Call
	CallID string
	Images []Image
	Usage  *Usage
	// ProviderData preserves opaque provider response blocks for subsequent turns.
	ProviderData json.RawMessage
	// ProviderSource names the model that produced ProviderData.
	ProviderSource string
}

// Usage is measured token usage reported by a provider for a request.
type Usage struct {
	InputTokens  int64
	OutputTokens int64
	CachedTokens int64
}

// Image is an image attached to a user message.
type Image struct {
	Mark string
	Mime string
	Data []byte `json:"-"`
	Path string `json:"path,omitempty"`
}

// Call is a model's request to invoke a tool.
type Call struct {
	ID        string
	Name      string
	Arguments json.RawMessage
}

// Tool describes a tool available to the model.
type Tool struct {
	Name             string
	Description      string
	Schema           json.RawMessage
	Run              func(context.Context, json.RawMessage) (string, error)
	RequiresApproval bool
}

// Provider makes one model request. Implementations must respect cancellation.
type Provider interface {
	Complete(context.Context, []Message, []Tool) (Message, error)
}

// Approver authorizes a specific tool call before execution.
type Approver interface {
	Approve(context.Context, Call) (bool, error)
}

// Engine executes model turns and tool calls. A turn is bounded to avoid endless loops.
type Engine struct {
	Provider       Provider
	Tools          []Tool
	Approver       Approver
	MaxSteps       int
	InputImages    []Image
	OnMessage      func(Message)
	OnDelta        func(string)
	OnTool         func(Call, string, string)
	SaveCheckpoint func([]Message) error
	AfterResponse  func(Message) bool
	DrainSteer     func() []Message // optional user messages injected mid-turn without cancelling
	Guard          func(Call, Tool) (bool, string)
	Compactor      *Compactor // nil: the history is sent as it is
}

// Run appends the user message and executes tool calls until the model completes.
func (e *Engine) Run(ctx context.Context, history []Message, text string) ([]Message, error) {
	if e.Provider == nil || e.MaxSteps <= 0 {
		return history, errors.New("agent: provider and positive step limit required")
	}
	tools := make(map[string]Tool, len(e.Tools))
	for _, tool := range e.Tools {
		if tool.Name == "" || tool.Run == nil {
			return history, errors.New("agent: invalid tool")
		}
		if _, ok := tools[tool.Name]; ok {
			return history, errors.New("agent: duplicate tool")
		}
		tools[tool.Name] = tool
	}
	messages := append(append([]Message(nil), history...), Message{Role: "user", Text: text, Images: e.InputImages})
	if e.SaveCheckpoint != nil {
		if err := e.SaveCheckpoint(messages); err != nil {
			return messages, err
		}
	}
	truncated, dropped, full, broken := 0, 0, 0, 0
	reads := rereads{seen: map[string]bool{}}
	for range e.MaxSteps {
		if err := ctx.Err(); err != nil {
			return messages, err
		}
		if e.Compactor != nil {
			compacted, err := e.Compactor.Compact(ctx, messages, false)
			if err != nil {
				return messages, err
			}
			reads.summarized = reads.summarized || ContextTokens(compacted) < ContextTokens(messages)
			messages = compacted
		}
		var response Message
		var err error
		streamed := false
		if provider, ok := e.Provider.(StreamingProvider); ok && e.OnDelta != nil {
			response, err = provider.Stream(ctx, messages, e.Tools, func(delta string) {
				if delta != "" {
					streamed = true
					e.OnDelta(delta)
				}
			})
		} else {
			response, err = e.Provider.Complete(ctx, messages, e.Tools)
		}
		if err != nil {
			if streamed {
				e.OnDelta("\n\n")
			}
			var bad *badCall
			switch {
			case errors.As(err, &bad) && broken < 2:
				broken++
				messages = append(messages, Message{Role: "user", Text: "Sua resposta anterior foi descartada: " + bad.Error() + ". Repita a chamada com argumentos em JSON válido."})
			case errors.As(err, &bad):
				return messages, bad
			case errors.Is(err, ErrContextFull) && full < 1 && e.Compactor != nil:
				full++
				compacted, compactErr := e.Compactor.Compact(ctx, messages, true)
				if compactErr != nil {
					return messages, compactErr
				}
				if ContextTokens(compacted) >= ContextTokens(messages) {
					return messages, ErrContextFull
				}
				messages = compacted
			case errors.Is(err, ErrContextFull):
				return messages, ErrContextFull
			case errors.Is(err, ErrTruncated) && truncated < 2:
				truncated++
				messages = append(messages, Message{Role: "user", Text: "Sua resposta anterior foi cortada no limite de saída e foi descartada. Continue em partes menores: crie arquivos grandes curtos e complete-os com edit_file."})
			case errors.Is(err, ErrDropped) && dropped < 1:
				dropped++
			case errors.Is(err, ErrTruncated):
				return messages, ErrTruncated
			case errors.Is(err, ErrDropped):
				return messages, ErrDropped
			default:
				return messages, err
			}
			continue
		}
		response.Role = "assistant"
		messages = append(messages, response)
		if e.SaveCheckpoint != nil {
			if err := e.SaveCheckpoint(messages); err != nil {
				return messages, err
			}
		}
		if e.OnMessage != nil {
			observed := response
			if streamed {
				observed.Text = ""
			}
			e.OnMessage(observed)
		}
		if e.AfterResponse != nil && e.AfterResponse(response) {
			for _, call := range response.Calls {
				messages = append(messages, Message{Role: "tool", CallID: call.ID, Text: "Aguardando autorização para implementar o plano."})
			}
			if e.SaveCheckpoint != nil {
				if err := e.SaveCheckpoint(messages); err != nil {
					return messages, err
				}
			}
			return messages, nil
		}
		if len(response.Calls) == 0 {
			if e.DrainSteer != nil {
				if extra := e.DrainSteer(); len(extra) > 0 {
					messages = append(messages, extra...)
					continue
				}
			}
			return messages, nil
		}
		if reads.stuck(response.Calls) {
			return messages, ErrThrashing
		}
		for i := 0; i < len(response.Calls); i++ {
			if err := ctx.Err(); err != nil {
				return messages, err
			}
			call := response.Calls[i]
			tool, ok := tools[call.Name]
			if !ok {
				err := fmt.Errorf("agent: unknown tool %q", call.Name)
				if e.OnTool != nil {
					e.OnTool(call, "failed", err.Error())
				}
				return messages, err
			}
			if !json.Valid(call.Arguments) {
				err := fmt.Errorf("agent: invalid arguments for %q", call.Name)
				if e.OnTool != nil {
					e.OnTool(call, "failed", err.Error())
				}
				return messages, err
			}
			canParallel := func(c Call, t Tool) bool {
				if !isReadOnlyTool(t) {
					return false
				}
				if e.Guard == nil {
					return true
				}
				allowed, _ := e.Guard(c, t)
				return allowed
			}
			if canParallel(call, tool) {
				j := i + 1
				for j < len(response.Calls) {
					next := response.Calls[j]
					nt, exists := tools[next.Name]
					if !exists || !json.Valid(next.Arguments) || !canParallel(next, nt) {
						break
					}
					j++
				}
				if j-i > 1 {
					batch := response.Calls[i:j]
					type toolOutcome struct {
						result string
						err    error
					}
					outcomes := make([]toolOutcome, len(batch))
					var wg sync.WaitGroup
					for idx, bc := range batch {
						if e.OnTool != nil {
							e.OnTool(bc, "running", "")
						}
						bt := tools[bc.Name]
						wg.Add(1)
						go func(k int, c Call, t Tool) {
							defer wg.Done()
							res, runErr := t.Run(ctx, c.Arguments)
							outcomes[k] = toolOutcome{result: res, err: runErr}
						}(idx, bc, bt)
					}
					wg.Wait()
					for idx, bc := range batch {
						res, runErr := outcomes[idx].result, outcomes[idx].err
						if runErr != nil {
							res += "\nTool error: " + runErr.Error()
						}
						status := "completed"
						if runErr != nil {
							status = "failed"
						}
						if e.OnTool != nil {
							e.OnTool(bc, status, res)
						}
						messages = append(messages, Message{Role: "tool", CallID: bc.ID, Text: res})
					}
					if e.SaveCheckpoint != nil {
						if err := e.SaveCheckpoint(messages); err != nil {
							return messages, err
						}
					}
					i = j - 1
					continue
				}
			}
			if e.OnTool != nil {
				e.OnTool(call, "running", "")
			}
			if e.Guard != nil {
				allowed, reason := e.Guard(call, tool)
				if !allowed {
					if e.OnTool != nil {
						e.OnTool(call, "failed", reason)
					}
					messages = append(messages, Message{Role: "tool", CallID: call.ID, Text: reason})
					if e.SaveCheckpoint != nil {
						if err := e.SaveCheckpoint(messages); err != nil {
							return messages, err
						}
					}
					continue
				}
			}
			if tool.RequiresApproval {
				if e.Approver == nil {
					return messages, errors.New("agent: approval required")
				}
				allowed, err := e.Approver.Approve(ctx, call)
				if err != nil {
					return messages, err
				}
				if !allowed {
					if e.OnTool != nil {
						e.OnTool(call, "failed", "Permission denied")
					}
					messages = append(messages, Message{Role: "tool", CallID: call.ID, Text: "Permission denied"})
					if e.SaveCheckpoint != nil {
						if err := e.SaveCheckpoint(messages); err != nil {
							return messages, err
						}
					}
					continue
				}
			}
			result, err := tool.Run(ctx, call.Arguments)
			if err != nil {
				result += "\nTool error: " + err.Error()
			}
			status := "completed"
			if err != nil {
				status = "failed"
			}
			if e.OnTool != nil {
				e.OnTool(call, status, result)
			}
			messages = append(messages, Message{Role: "tool", CallID: call.ID, Text: result})
			if e.SaveCheckpoint != nil {
				if err := e.SaveCheckpoint(messages); err != nil {
					return messages, err
				}
			}
		}
		if e.DrainSteer != nil {
			if extra := e.DrainSteer(); len(extra) > 0 {
				messages = append(messages, extra...)
			}
		}
	}
	return messages, errors.New("agent: step limit reached")
}

// rereads notices a run that only repeats earlier reads after being summarized.
type rereads struct {
	seen       map[string]bool
	summarized bool
	repeated   int // steps in a row
}

func (r *rereads) stuck(calls []Call) bool {
	again := r.summarized
	for _, call := range calls {
		switch call.Name {
		case "read_file", "list_files", "search_files":
			key := call.Name + string(call.Arguments)
			again = again && r.seen[key]
			r.seen[key] = true
		case "write_file", "edit_file": // the files changed: reading again is work
			clear(r.seen)
			again = false
		default:
			again = false
		}
	}
	if !again {
		r.repeated = 0
		return false
	}
	r.repeated++
	return r.repeated >= 3
}

// isReadOnlyTool reports whether a tool can run concurrently with other reads.
func isReadOnlyTool(tool Tool) bool {
	if tool.RequiresApproval {
		return false
	}
	switch tool.Name {
	case "read_file", "list_files", "search_files":
		return true
	default:
		return false
	}
}
