// Package acptest is a scripted ACP agent for tests. It runs no model.
package acptest

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"strings"

	sdk "github.com/coder/acp-go-sdk"
)

type agent struct {
	servers []string // MCP servers of the conversation
	conn    *sdk.AgentSideConnection
	mode    sdk.SessionModeId
	model   string
	effort  string
	cancel  chan struct{}
}

// Run serves the agent on stdio until the client disconnects.
//
// Prompts: "reject key" fails as a refused API key does; "run X" asks permission to run X;
// "edit X" asks to edit X naming only its path, as codex-acp does; "env NAME" answers with that
// variable; "mcp" answers with the MCP servers it was given; "context" answers with what came along with the message; "model" answers with the model and effort in use; "wait" blocks until cancelled; anything else is echoed in two
// chunks after a plan and a tool call.
func Run() {
	a := &agent{mode: "auto", model: "big", effort: "low", cancel: make(chan struct{}, 1)}
	a.conn = sdk.NewAgentSideConnection(a, os.Stdout, os.Stdin)
	<-a.conn.Done()
}

func (a *agent) Initialize(context.Context, sdk.InitializeRequest) (sdk.InitializeResponse, error) {
	return sdk.InitializeResponse{
		ProtocolVersion: sdk.ProtocolVersionNumber,
		AgentCapabilities: sdk.AgentCapabilities{
			PromptCapabilities:  sdk.PromptCapabilities{Image: true},
			SessionCapabilities: sdk.SessionCapabilities{Resume: &sdk.SessionResumeCapabilities{}},
			McpCapabilities:     sdk.McpCapabilities{Http: os.Getenv("LUNA_FAKE_NO_MCP") == ""},
		},
	}, nil
}

// modes mimics the Claude adapter, which may start in a mode that does not ask.
func modes() *sdk.SessionModeState {
	return &sdk.SessionModeState{CurrentModeId: "auto", AvailableModes: []sdk.SessionMode{
		{Id: "auto", Name: "Auto"}, {Id: "default", Name: "Ask"}, {Id: "bypassPermissions", Name: "Bypass"},
		{Id: "read-only", Name: "Read only"}, {Id: "agent-full-access", Name: "Full access"},
	}}
}

// list publishes the commands, one of them a skill as codex-acp names it.
func (a *agent) list(ctx context.Context) {
	_ = a.conn.SessionUpdate(ctx, sdk.SessionNotification{SessionId: "conversation-1", Update: sdk.SessionUpdate{
		AvailableCommandsUpdate: &sdk.SessionAvailableCommandsUpdate{AvailableCommands: []sdk.AvailableCommand{
			{Name: "craft", Description: "Desenhar telas"},
			{Name: "compact", Description: "Resumir a conversa"},
			{Name: "$review-skill", Description: "Revisar"},
		}},
	}})
}

func (a *agent) keep(servers []sdk.McpServer) {
	a.servers = nil
	for _, s := range servers {
		if s.Http != nil {
			a.servers = append(a.servers, s.Http.Name+" "+s.Http.Url)
		}
	}
}

func (a *agent) NewSession(ctx context.Context, r sdk.NewSessionRequest) (sdk.NewSessionResponse, error) {
	a.keep(r.McpServers)
	a.list(ctx)
	return sdk.NewSessionResponse{SessionId: "conversation-1", Modes: modes(), ConfigOptions: a.config()}, nil
}

func (a *agent) ResumeSession(ctx context.Context, r sdk.ResumeSessionRequest) (sdk.ResumeSessionResponse, error) {
	a.keep(r.McpServers)
	a.list(ctx)
	return sdk.ResumeSessionResponse{Modes: modes(), ConfigOptions: a.config()}, nil
}

func (a *agent) SetSessionMode(_ context.Context, r sdk.SetSessionModeRequest) (sdk.SetSessionModeResponse, error) {
	a.mode = r.ModeId
	return sdk.SetSessionModeResponse{}, nil
}

func (a *agent) Cancel(context.Context, sdk.CancelNotification) error {
	select {
	case a.cancel <- struct{}{}:
	default:
	}
	return nil
}

func (a *agent) Prompt(ctx context.Context, r sdk.PromptRequest) (sdk.PromptResponse, error) {
	// session/cancel cancels ctx; the scripted turn still reports its end.
	stop := ctx.Done()
	ctx = context.WithoutCancel(ctx)
	send := func(u sdk.SessionUpdate) {
		_ = a.conn.SessionUpdate(ctx, sdk.SessionNotification{SessionId: r.SessionId, Update: u})
	}
	say := func(s string) { send(sdk.UpdateAgentMessageText(s)) }
	done := sdk.PromptResponse{StopReason: sdk.StopReasonEndTurn}
	text := r.Prompt[0].Text.Text
	switch {
	case text == "reject key":
		return done, sdk.NewAuthRequired(nil)
	case strings.HasPrefix(text, "env "):
		say(os.Getenv(text[4:]))
	case strings.HasPrefix(text, "blocks"): // what the prompt was made of
		for _, b := range r.Prompt {
			switch {
			case b.Image != nil:
				say("(picture " + b.Image.MimeType + ")")
			case b.ResourceLink != nil:
				say("(link " + b.ResourceLink.Name + ")")
			default:
				say("(" + b.Text.Text + ")")
			}
		}
	case text == "context":
		for _, b := range r.Prompt[1:] {
			say(b.Text.Text)
		}
	case text == "usage":
		send(sdk.SessionUpdate{UsageUpdate: &sdk.SessionUsageUpdate{SessionUpdate: "usage_update", Used: 110000, Size: 272000}})
	case text == "mcp":
		say("servers: " + strings.Join(a.servers, ", "))
	case text == "model":
		say(a.model + " " + a.effort)
	case text == "mode":
		say(string(a.mode))
	case text == "wait":
		say("waiting")
		select {
		case <-a.cancel:
		case <-stop:
		}
		done.StopReason = sdk.StopReasonCancelled
	case strings.HasPrefix(text, "edit "):
		res, err := a.conn.RequestPermission(ctx, sdk.RequestPermissionRequest{
			SessionId: r.SessionId,
			ToolCall: sdk.ToolCallUpdate{
				ToolCallId: "t2",
				Title:      sdk.PatchSet("Edit files"),
				Locations:  sdk.PatchSet([]sdk.ToolCallLocation{{Path: text[5:]}, {Path: "b.txt"}}),
			},
			Options: []sdk.PermissionOption{{OptionId: "deny", Name: "Negar", Kind: sdk.PermissionOptionKindRejectOnce}},
		})
		if err != nil || res.Outcome.Selected == nil {
			return done, err
		}
	case strings.HasPrefix(text, "run "):
		input, _ := json.Marshal(map[string]string{"command": text[4:]})
		send(sdk.StartToolCall("t1", "Executar comando", sdk.WithStartStatus(sdk.ToolCallStatusPending)))
		res, err := a.conn.RequestPermission(ctx, sdk.RequestPermissionRequest{
			SessionId: r.SessionId,
			ToolCall: sdk.ToolCallUpdate{
				ToolCallId: "t1",
				Title:      sdk.PatchSet("Executar comando"),
				RawInput:   sdk.PatchSet(json.RawMessage(input)),
			},
			Options: []sdk.PermissionOption{
				{OptionId: "allow", Name: "Permitir uma vez", Kind: sdk.PermissionOptionKindAllowOnce},
				{OptionId: "deny", Name: "Negar", Kind: sdk.PermissionOptionKindRejectOnce},
			},
		})
		if err != nil {
			return done, err
		}
		answer := "cancelled"
		if s := res.Outcome.Selected; s != nil {
			answer = string(s.OptionId)
		}
		send(sdk.UpdateToolCall("t1", sdk.WithUpdateStatus(sdk.ToolCallStatusCompleted)))
		say("answer:" + answer)
	case text == "details":
		id := func(s string) *sdk.MessageId { m := sdk.MessageId(s); return &m }
		message := func(m, s string) {
			send(sdk.SessionUpdate{AgentMessageChunk: &sdk.SessionUpdateAgentMessageChunk{
				Content: sdk.TextBlock(s), MessageId: id(m)}})
		}
		message("m1", "primeira")
		send(sdk.StartToolCall("t3", "Listar", sdk.WithStartRawInput(map[string]string{"command": "ls plugins"})))
		png := base64.StdEncoding.EncodeToString([]byte("\x89PNG\r\n\x1a\n0000"))
		send(sdk.UpdateToolCall("t3", sdk.WithUpdateStatus(sdk.ToolCallStatusCompleted), sdk.WithUpdateContent([]sdk.ToolCallContent{
			sdk.ToolContent(sdk.TextBlock("notas")), sdk.ToolContent(sdk.ImageBlock(png, "image/png")),
		})))
		message("m2", "segunda")
	default:
		send(sdk.UpdatePlan(sdk.PlanEntry{Content: "Responder", Status: sdk.PlanEntryStatusInProgress, Priority: sdk.PlanEntryPriorityMedium}))
		send(sdk.StartToolCall("t0", "Ler arquivo", sdk.WithStartStatus(sdk.ToolCallStatusCompleted)))
		say("echo: ")
		say(text)
	}
	return done, nil
}

// The rest of sdk.Agent is not used by Luna.

func (a *agent) Authenticate(context.Context, sdk.AuthenticateRequest) (r sdk.AuthenticateResponse, _ error) {
	return r, nil
}

func (a *agent) Logout(context.Context, sdk.LogoutRequest) (r sdk.LogoutResponse, _ error) {
	return r, nil
}

func (a *agent) CloseSession(context.Context, sdk.CloseSessionRequest) (r sdk.CloseSessionResponse, _ error) {
	return r, nil
}

func (a *agent) DeleteSession(context.Context, sdk.DeleteSessionRequest) (r sdk.DeleteSessionResponse, _ error) {
	return r, nil
}

func (a *agent) ListSessions(context.Context, sdk.ListSessionsRequest) (r sdk.ListSessionsResponse, _ error) {
	return r, nil
}

// config offers two models; only "big" has effort levels, and "broken" is
// listed but refused.
func (a *agent) config() []sdk.SessionConfigOption {
	selector := func(id string, category sdk.SessionConfigOptionCategory, current string, values ...string) sdk.SessionConfigOption {
		list := make(sdk.SessionConfigSelectOptionsUngrouped, len(values))
		for i, v := range values {
			list[i] = sdk.SessionConfigSelectOption{Value: sdk.SessionConfigValueId(v), Name: v}
		}
		return sdk.SessionConfigOption{Select: &sdk.SessionConfigOptionSelect{
			Type: "select", Id: sdk.SessionConfigId(id), Name: id, Category: &category,
			CurrentValue: sdk.SessionConfigValueId(current), Options: sdk.SessionConfigSelectOptions{Ungrouped: &list},
		}}
	}
	options := []sdk.SessionConfigOption{
		selector("model", sdk.SessionConfigOptionCategoryModel, a.model, "big", "small", "broken"),
	}
	if a.model == "big" {
		options = append(options, selector("effort", sdk.SessionConfigOptionCategoryThoughtLevel, a.effort, "low", "high"))
	}
	return options
}

func (a *agent) SetSessionConfigOption(_ context.Context, r sdk.SetSessionConfigOptionRequest) (sdk.SetSessionConfigOptionResponse, error) {
	v := r.ValueId
	switch {
	case v.Value == "broken":
		return sdk.SetSessionConfigOptionResponse{}, sdk.NewInternalError(nil)
	case v.ConfigId == "model":
		a.model = string(v.Value)
	default:
		a.effort = string(v.Value)
	}
	return sdk.SetSessionConfigOptionResponse{ConfigOptions: a.config()}, nil
}
