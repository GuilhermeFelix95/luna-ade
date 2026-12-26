// Package acp talks to an agent process with the Agent Client Protocol.
package acp

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"time"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/core"
	"luna/internal/drivers"
	"luna/internal/proctree"
)

const (
	startTimeout = time.Minute
	stopGrace    = 2 * time.Second
	killGrace    = 500 * time.Millisecond // what ignores SIGTERM is killed after it
)

// Driver runs one agent process per conversation.
type Driver struct {
	Path string
	Args []string
	Env  []string // complete environment of the process
	// Mode is the permission mode the session must be in. Empty only for agents
	// whose permissions are set by Env.
	Mode string
}

var errNoBrowser = errors.New("Este agente não aceita o navegador (MCP por HTTP). Desligue o navegador ou troque de agente.")

// Open starts the agent, then creates or resumes a conversation in cfg.Dir.
// ctx only limits the start.
func (d Driver) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	c, err := d.spawn(cfg.Dir)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", core.ErrAgentFailed, err)
	}
	if err := c.start(ctx, cfg, sdk.SessionModeId(d.Mode)); err != nil {
		_ = c.Stop()
		if errors.Is(err, errNoBrowser) {
			return nil, err // written to be read
		}
		var rpc *sdk.RequestError
		if errors.As(err, &rpc) && rpc.Code == -32000 { // ACP auth_required
			return nil, core.ErrAuthRequired
		}
		if errors.Is(err, context.DeadlineExceeded) {
			return nil, core.ErrAgentTimeout
		}
		return nil, fmt.Errorf("%w: %v %s", core.ErrAgentFailed, err, c.stderr.String())
	}
	return c, nil
}

// start runs the handshake. A conversation whose folder is still to come waits
// between its two steps, for as long as ctx allows.
func (c *conversation) start(ctx context.Context, cfg drivers.ConversationConfig, mode sdk.SessionModeId) error {
	// limited bounds one step: an agent that stops answering is given up on.
	limited := func(step func(context.Context) error) error {
		bounded, cancel := context.WithTimeout(ctx, startTimeout)
		defer cancel()
		err := step(bounded)
		if err != nil && errors.Is(bounded.Err(), context.DeadlineExceeded) {
			return context.DeadlineExceeded
		}
		return err
	}
	var init sdk.InitializeResponse
	err := limited(func(ctx context.Context) (err error) {
		init, err = c.conn.Initialize(ctx, sdk.InitializeRequest{ProtocolVersion: sdk.ProtocolVersionNumber})
		return err
	})
	if err != nil {
		return err
	}
	if cfg.Later != nil {
		select {
		case cfg.Dir = <-cfg.Later:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return limited(func(ctx context.Context) error { return c.handshake(ctx, cfg, init, mode) })
}

func (d Driver) spawn(dir string) (*conversation, error) {
	inRead, inWrite, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	outRead, outWrite, err := os.Pipe()
	if err != nil {
		return nil, errors.Join(err, inRead.Close(), inWrite.Close())
	}
	if err := proctree.SafeArgs(d.Path, d.Args); err != nil {
		return nil, errors.Join(err, inRead.Close(), inWrite.Close(), outRead.Close(), outWrite.Close())
	}
	stderr := &tail{}
	cmd := exec.Command(d.Path, d.Args...)
	cmd.Dir, cmd.Env = dir, d.Env
	cmd.Stdin, cmd.Stdout, cmd.Stderr = inRead, outWrite, stderr
	proctree.Lead(cmd) // to kill the whole tree
	cmd.WaitDelay = stopGrace
	err = cmd.Start()
	_, _ = inRead.Close(), outWrite.Close() // the child has its own copies
	if err != nil {
		return nil, errors.Join(err, inWrite.Close(), outRead.Close())
	}
	c := &conversation{
		cmd:     cmd,
		input:   inWrite,
		group:   proctree.Join(cmd.Process),
		stderr:  stderr,
		events:  make(chan drivers.Event, 64),
		stopped: make(chan struct{}),
		exited:  make(chan struct{}),
		listed:  make(chan struct{}),
		pending: map[string]pending{},
	}
	c.conn = sdk.NewClientSideConnection(c, inWrite, outRead)
	// Protocol diagnostics may carry conversation content: keep them out of logs.
	c.conn.SetLogger(slog.New(slog.DiscardHandler))
	go c.wait(inWrite, outRead)
	return c, nil
}

// handshake declares no fs or terminal capability: the agent uses its own tools.
func (c *conversation) handshake(ctx context.Context, cfg drivers.ConversationConfig, init sdk.InitializeResponse, mode sdk.SessionModeId) error {
	c.canResume = init.AgentCapabilities.SessionCapabilities.Resume != nil
	c.seesImages = init.AgentCapabilities.PromptCapabilities.Image
	c.questionMCP = cfg.Question != "" && init.AgentCapabilities.McpCapabilities.Http
	servers := []sdk.McpServer{}
	if cfg.Browser != "" {
		if !init.AgentCapabilities.McpCapabilities.Http {
			return errNoBrowser
		}
		servers = append(servers, sdk.McpServer{Http: &sdk.McpServerHttpInline{
			Type: "http", Name: "luna-browser", Url: cfg.Browser, Headers: []sdk.HttpHeader{},
		}})
	}
	if cfg.Question != "" && init.AgentCapabilities.McpCapabilities.Http {
		servers = append(servers, sdk.McpServer{Http: &sdk.McpServerHttpInline{
			Type: "http", Name: "luna-question", Url: cfg.Question, Headers: []sdk.HttpHeader{},
		}})
	}
	if cfg.PluginTools != "" && init.AgentCapabilities.McpCapabilities.Http {
		servers = append(servers, sdk.McpServer{Http: &sdk.McpServerHttpInline{
			Type: "http", Name: "luna-plugins", Url: cfg.PluginTools, Headers: []sdk.HttpHeader{},
		}})
	}
	var modes *sdk.SessionModeState
	if cfg.ResumeID != "" && init.AgentCapabilities.SessionCapabilities.Resume != nil {
		res, err := c.conn.ResumeSession(ctx, sdk.ResumeSessionRequest{
			SessionId: sdk.SessionId(cfg.ResumeID), Cwd: cfg.Dir, McpServers: servers,
		})
		// A conversation the agent no longer has is replaced by a new one.
		if err == nil {
			c.id, c.resumed, modes = sdk.SessionId(cfg.ResumeID), true, res.Modes
			c.setConfig(res.ConfigOptions)
		}
	}
	if !c.resumed {
		res, err := c.conn.NewSession(ctx, sdk.NewSessionRequest{Cwd: cfg.Dir, McpServers: servers})
		if err != nil {
			return err
		}
		c.id, modes = res.SessionId, res.Modes
		c.setConfig(res.ConfigOptions)
	}
	c.mode = mode
	return c.enforce(ctx, mode, modes)
}

// enforce puts the agent in the permission mode the user chose: its own default
// may approve by itself (specs/regras-de-negocio.md, rule 9). An agent that
// cannot be put in it does not open.
func (c *conversation) enforce(ctx context.Context, mode sdk.SessionModeId, modes *sdk.SessionModeState) error {
	if mode == "" {
		return nil
	}
	if modes != nil {
		if modes.CurrentModeId == mode {
			return nil
		}
		for _, m := range modes.AvailableModes {
			if m.Id == mode {
				_, err := c.conn.SetSessionMode(ctx, sdk.SetSessionModeRequest{SessionId: c.id, ModeId: mode})
				return err
			}
		}
	}
	return fmt.Errorf("the agent does not offer the permission mode %q", mode)
}
