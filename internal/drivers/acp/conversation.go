package acp

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"sync"
	"time"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/proctree"
)

const cancelTimeout = 5 * time.Second

type pending struct {
	options []core.Option
	answer  chan string // option id; "" cancels
}

type conversation struct {
	seesImages  bool // the agent takes pictures in a prompt
	questionMCP bool // luna-question MCP HTTP server was attached
	cmd         *exec.Cmd
	group       *proctree.Group
	input       *os.File
	conn        *sdk.ClientSideConnection
	stderr      *tail
	id          sdk.SessionId
	resumed     bool
	canResume   bool

	events   chan drivers.Event
	sending  sync.RWMutex // held while sending, so events closes safely
	closed   bool
	stopped  chan struct{} // closed by Stop or exit: nobody will read more
	stopOnce sync.Once
	exited   chan struct{}

	mode sdk.SessionModeId // permission mode to keep; "" when set by the environment

	listed  chan struct{} // closed when the commands arrive
	listing sync.Once

	mu       sync.Mutex
	commands []core.Command
	config   []sdk.SessionConfigOption
	pending  map[string]pending
	last     int // request counter
}

func (c *conversation) Events() <-chan drivers.Event { return c.events }
func (c *conversation) Ref() string                  { return string(c.id) }
func (c *conversation) Resumed() bool                { return c.resumed }
func (c *conversation) CanResume() bool              { return c.canResume }
func (c *conversation) QuestionMCP() bool            { return c.questionMCP }
func (c *conversation) Alive() bool {
	select {
	case <-c.exited:
		return false
	default:
		return true
	}
}

func (c *conversation) emit(ev drivers.Event) {
	c.sending.RLock()
	defer c.sending.RUnlock()
	if c.closed {
		return
	}
	select {
	case c.events <- ev:
	case <-c.stopped:
	}
}

// wait reaps the process and closes the events.
func (c *conversation) wait(stdin, stdout *os.File) {
	err := c.cmd.Wait()
	c.group.Kill() // leftovers of the group
	defer c.group.Close()
	close(c.exited)
	// Let what the process wrote before exiting be handled.
	select {
	case <-c.conn.Done():
	case <-time.After(stopGrace):
	}
	_, _ = stdin.Close(), stdout.Close()
	code := -1
	var exit *exec.ExitError
	if err == nil {
		code = 0
	} else if errors.As(err, &exit) {
		code = exit.ExitCode()
	}
	c.emit(drivers.Exit{Code: code})
	c.abandon()
	c.sending.Lock()
	defer c.sending.Unlock()
	c.closed = true
	close(c.events)
}

func (c *conversation) abandon() { c.stopOnce.Do(func() { close(c.stopped) }) }

// Stop ends the process and everything it started.
func (c *conversation) Stop() error {
	c.abandon()
	var tree proctree.Tree
	select {
	case <-c.exited: // its pid may belong to something else by now
	default:
		tree = proctree.Descendants(c.cmd.Process.Pid) // before they lose their parent
	}
	if runtime.GOOS == "windows" {
		_ = c.input.Close() // the polite way there
	}
	c.group.Terminate()
	select {
	case <-c.exited:
	case <-time.After(stopGrace):
		c.group.Kill()
		<-c.exited
	}
	tree.End(killGrace)
	return nil
}

// Prompt implements drivers.Conversation.
func (c *conversation) Prompt(text string, files []drivers.File, more ...string) {
	// The message goes first: agents read a command at the start of it.
	blocks := promptBlocks(text, files, c.seesImages)
	for _, m := range more {
		blocks = append(blocks, sdk.TextBlock(m))
	}
	go func() {
		// The SDK returns only after the updates sent before the response.
		_, err := c.conn.Prompt(context.Background(), sdk.PromptRequest{
			SessionId: c.id, Prompt: blocks,
		})
		// Some agents answer a cancelled turn with an error, not a stop reason.
		var rpc *sdk.RequestError
		if errors.As(err, &rpc) {
			switch rpc.Code {
			case -32800: // cancelled
				err = nil
			case -32000: // ACP auth_required
				err = core.ErrAuthRequired
			}
		}
		c.emit(drivers.TurnEnd{Err: err})
	}()
}

// Cancel implements drivers.Conversation.
func (c *conversation) Cancel() error {
	ctx, cancel := context.WithTimeout(context.Background(), cancelTimeout)
	defer cancel()
	err := c.conn.Cancel(ctx, sdk.CancelNotification{SessionId: c.id})
	c.mu.Lock()
	defer c.mu.Unlock()
	for id, p := range c.pending {
		p.answer <- ""
		delete(c.pending, id)
	}
	return err
}

// Respond implements drivers.Conversation. Only an offered option is accepted.
func (c *conversation) Respond(requestID, optionID string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p, ok := c.pending[requestID]
	if ok {
		for _, o := range p.options {
			if o.ID == optionID {
				p.answer <- optionID
				delete(c.pending, requestID)
				return nil
			}
		}
	}
	return core.ErrNotFound
}

// RequestPermission implements sdk.Client. It waits for the user: nothing is
// approved by timeout.
func (c *conversation) RequestPermission(ctx context.Context, req sdk.RequestPermissionRequest) (sdk.RequestPermissionResponse, error) {
	options := make([]core.Option, len(req.Options))
	for i, o := range req.Options {
		options[i] = core.Option{ID: string(o.OptionId), Name: o.Name, Kind: string(o.Kind)}
	}
	p := pending{options: options, answer: make(chan string, 1)}
	c.mu.Lock()
	c.last++
	id := strconv.Itoa(c.last)
	c.pending[id] = p
	c.mu.Unlock()

	title, _ := req.ToolCall.Title.Value()
	c.emit(drivers.Permission{RequestID: id, Title: title, Detail: detail(req.ToolCall), Options: options})

	cancelled := sdk.RequestPermissionResponse{Outcome: sdk.NewRequestPermissionOutcomeCancelled()}
	select {
	case choice := <-p.answer:
		if choice == "" {
			return cancelled, nil
		}
		return sdk.RequestPermissionResponse{
			Outcome: sdk.NewRequestPermissionOutcomeSelected(sdk.PermissionOptionId(choice)),
		}, nil
	case <-ctx.Done():
	case <-c.stopped:
	}
	c.mu.Lock()
	delete(c.pending, id)
	c.mu.Unlock()
	return cancelled, nil
}

// SessionUpdate implements sdk.Client.
func (c *conversation) SessionUpdate(_ context.Context, n sdk.SessionNotification) error {
	switch u := n.Update; {
	case u.AvailableCommandsUpdate != nil:
		c.setCommands(u.AvailableCommandsUpdate.AvailableCommands)
	case u.ConfigOptionUpdate != nil:
		c.setConfig(u.ConfigOptionUpdate.ConfigOptions)
	case u.AgentMessageChunk != nil:
		if t := u.AgentMessageChunk.Content.Text; t != nil {
			c.emit(drivers.Text{Text: t.Text, ID: messageID(u.AgentMessageChunk.MessageId)})
		}
	case u.AgentThoughtChunk != nil:
		if t := u.AgentThoughtChunk.Content.Text; t != nil {
			c.emit(drivers.Text{Text: t.Text, Thought: true, ID: messageID(u.AgentThoughtChunk.MessageId)})
		}
	case u.ToolCall != nil:
		call := drivers.ToolCall{
			ID: string(u.ToolCall.ToolCallId), Title: u.ToolCall.Title, Status: string(u.ToolCall.Status),
			Input: toolInput(u.ToolCall.RawInput),
		}
		call.Output, call.Images = toolResult(u.ToolCall.Content, u.ToolCall.RawOutput)
		c.emit(call)
	case u.ToolCallUpdate != nil:
		title, _ := u.ToolCallUpdate.Title.Value()
		status, _ := u.ToolCallUpdate.Status.Value()
		input, _ := u.ToolCallUpdate.RawInput.Value()
		content, _ := u.ToolCallUpdate.Content.Value()
		output, _ := u.ToolCallUpdate.RawOutput.Value()
		call := drivers.ToolCall{ID: string(u.ToolCallUpdate.ToolCallId), Title: title, Status: string(status),
			Input: toolInput(input)}
		call.Output, call.Images = toolResult(content, output)
		c.emit(call)
	case u.UsageUpdate != nil:
		c.emit(drivers.Context{Usage: core.ContextUsage{Used: u.UsageUpdate.Used, Size: u.UsageUpdate.Size}})
	case u.Plan != nil:
		entries := make([]core.PlanEntry, len(u.Plan.Entries))
		for i, e := range u.Plan.Entries {
			entries[i] = core.PlanEntry{Content: e.Content, Status: string(e.Status)}
		}
		c.emit(drivers.Plan{Entries: entries})
	}
	return nil
}

func messageID(id *sdk.MessageId) string {
	if id == nil {
		return ""
	}
	return string(*id)
}
