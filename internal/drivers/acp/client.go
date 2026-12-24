package acp

import (
	"bytes"
	"context"
	"encoding/json"
	"sync"

	sdk "github.com/coder/acp-go-sdk"
)

// The client declares no fs or terminal capability, so these are refused.

func (*conversation) ReadTextFile(context.Context, sdk.ReadTextFileRequest) (r sdk.ReadTextFileResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodFsReadTextFile)
}

func (*conversation) WriteTextFile(context.Context, sdk.WriteTextFileRequest) (r sdk.WriteTextFileResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodFsWriteTextFile)
}

func (*conversation) CreateTerminal(context.Context, sdk.CreateTerminalRequest) (r sdk.CreateTerminalResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodTerminalCreate)
}

func (*conversation) KillTerminal(context.Context, sdk.KillTerminalRequest) (r sdk.KillTerminalResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodTerminalKill)
}

func (*conversation) TerminalOutput(context.Context, sdk.TerminalOutputRequest) (r sdk.TerminalOutputResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodTerminalOutput)
}

func (*conversation) ReleaseTerminal(context.Context, sdk.ReleaseTerminalRequest) (r sdk.ReleaseTerminalResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodTerminalRelease)
}

func (*conversation) WaitForTerminalExit(context.Context, sdk.WaitForTerminalExitRequest) (r sdk.WaitForTerminalExitResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodTerminalWaitForExit)
}

const maxDetail = 20 * 1024

// describe shows what would run: a shell command as is, anything else as the
// whole input, so that nothing the user approves is hidden.
func describe(input json.RawMessage) string {
	var fields struct {
		Command string `json:"command"`
	}
	text := ""
	if json.Unmarshal(input, &fields) == nil {
		text = fields.Command
	}
	if text == "" && len(input) > 0 {
		var pretty bytes.Buffer
		if json.Indent(&pretty, input, "", "  ") == nil {
			text = pretty.String()
		} else {
			text = string(input)
		}
	}
	if len(text) > maxDetail {
		text = text[:maxDetail] + "\n… (cortado: " + "negue se não puder conferir o restante)"
	}
	return text
}

// tail keeps the end of the process's error output.
type tail struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if extra := len(t.buf) - 2048; extra > 0 {
		t.buf = append([]byte(nil), t.buf[extra:]...)
	}
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.buf)
}

// Elicitation is not declared either.

func (*conversation) CreateElicitation(context.Context, sdk.CreateElicitationRequest) (r sdk.CreateElicitationResponse, _ error) {
	return r, sdk.NewMethodNotFound(sdk.ClientMethodElicitationCreate)
}

func (*conversation) CompleteElicitation(context.Context, sdk.CompleteElicitationNotification) error {
	return sdk.NewMethodNotFound(sdk.ClientMethodElicitationComplete)
}
