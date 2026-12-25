package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
)

// DelegateTool runs independent child agents concurrently, sharing the same
// tools and approval policy. Children cannot recursively spawn other children.
func DelegateTool(provider Provider, tools []Tool, approver Approver, maxAgents int, guard func(Call, Tool) (bool, string), compactor *Compactor, onMessage func(uint64, int, Message), onTool func(uint64, int, Call, string, string), onDone func(uint64, int, string)) Tool {
	if maxAgents < 1 {
		maxAgents = 1
	}
	if maxAgents > 16 {
		maxAgents = 16
	}
	maxTasks := max(8, maxAgents) // more than run at once: the rest wait
	var next atomic.Uint64
	return Tool{Name: "delegate_tasks", Description: fmt.Sprintf("Run up to %d independent tasks per call, %d at a time. Each subagent uses the same permissions and working directory. Provide enough context for each task.", maxTasks, maxAgents), Schema: json.RawMessage(`{"type":"object","properties":{"tasks":{"type":"array","items":{"type":"string"},"minItems":1,"maxItems":` + strconv.Itoa(maxTasks) + `}},"required":["tasks"],"additionalProperties":false}`), Run: func(ctx context.Context, input json.RawMessage) (string, error) {
		var args struct {
			Tasks []string `json:"tasks"`
		}
		if err := json.Unmarshal(input, &args); err != nil || len(args.Tasks) == 0 || len(args.Tasks) > maxTasks {
			return "", fmt.Errorf("invalid number of subagent tasks: send 1 to %d per call", maxTasks)
		}
		for _, task := range args.Tasks {
			if strings.TrimSpace(task) == "" || len(task) > 32000 {
				return "", errors.New("invalid subagent task")
			}
		}
		runID := next.Add(1)
		output := make([]string, len(args.Tasks))
		var wg sync.WaitGroup
		slots := make(chan struct{}, maxAgents)
		for i, task := range args.Tasks {
			wg.Add(1)
			go func(index int, task string) {
				defer wg.Done()
				select {
				case slots <- struct{}{}:
					defer func() { <-slots }()
				case <-ctx.Done():
					output[index] = fmt.Sprintf("Subagente %d: cancelado", index+1)
					return
				}
				child := Engine{Provider: provider, Tools: tools, Approver: approver, MaxSteps: 50, Guard: guard, Compactor: compactor, OnMessage: func(m Message) {
					if onMessage != nil {
						onMessage(runID, index, m)
					}
				}, OnTool: func(call Call, status, result string) {
					if onTool != nil {
						onTool(runID, index, call, status, result)
					}
				}}
				history := []Message{{Role: "system", Text: "Você é um subagente da Luna. Execute a tarefa atribuída, use as ferramentas disponíveis e relate resultados e limitações ao agente principal."}}
				messages, err := child.Run(ctx, history, task)
				if err != nil {
					output[index] = fmt.Sprintf("Subagente %d: erro: %v", index+1, err)
					if onDone != nil {
						onDone(runID, index, "failed")
					}
					return
				}
				var text strings.Builder
				for _, m := range messages {
					if m.Role == "assistant" && m.Text != "" {
						if text.Len() > 0 {
							text.WriteByte('\n')
						}
						text.WriteString(m.Text)
					}
				}
				answer := text.String()
				if len(answer) > 16000 {
					answer = strings.ToValidUTF8(answer[:16000], "") + "…"
				}
				output[index] = fmt.Sprintf("Subagente %d: %s", index+1, answer)
				if onDone != nil {
					onDone(runID, index, "completed")
				}
			}(i, task)
		}
		wg.Wait()
		if err := ctx.Err(); err != nil {
			return "", err
		}
		return strings.Join(output, "\n\n"), nil
	}}
}
