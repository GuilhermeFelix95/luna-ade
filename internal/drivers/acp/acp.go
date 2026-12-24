// Package acp talks to an agent process with the Agent Client Protocol.
package acp

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"time"

	sdk "github.com/coder/acp-go-sdk"

	"luna/internal/core"
	"luna/internal/drivers"
)

const (
	// askMode is the permission mode in which the agent asks before acting.
	askMode      = sdk.SessionModeId("default")
	startTimeout = time.Minute
	stopGrace    = 2 * time.Second
)

// Driver runs one agent process per conversation.
type Driver struct {
	Path string
	Args []string
	Env  []string // complete environment of the process
}

// Open starts the agent, then creates or resumes a conversation in cfg.Dir.
// ctx only limits the start.
func (d Driver) Open(ctx context.Context, cfg drivers.ConversationConfig) (drivers.Conversation, error) {
	c, err := d.spawn(cfg.Dir)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", core.ErrAgentFailed, err)
	}
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	if err := c.handshake(ctx, cfg); err != nil {
		_ = c.Stop()
		var rpc *sdk.RequestError
		if errors.As(err, &rpc) && rpc.Code == -32000 { // ACP auth_required
			return nil, core.ErrAuthRequired
		}
		detail := c.stderr.String()
		if cfg.APIKey != "" {
			detail = strings.ReplaceAll(detail, cfg.APIKey, "***")
		}
		return nil, fmt.Errorf("%w: %v %s", core.ErrAgentFailed, err, detail)
	}
	return c, nil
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
	stderr := &tail{}
	cmd := exec.Command(d.Path, d.Args...)
	cmd.Dir, cmd.Env = dir, d.Env
	cmd.Stdin, cmd.Stdout, cmd.Stderr = inRead, outWrite, stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} // to kill the whole tree
	cmd.WaitDelay = stopGrace
	err = cmd.Start()
	_, _ = inRead.Close(), outWrite.Close() // the child has its own copies
	if err != nil {
		return nil, errors.Join(err, inWrite.Close(), outRead.Close())
	}
	c := &conversation{
		cmd:     cmd,
		stderr:  stderr,
		events:  make(chan drivers.Event, 64),
		stopped: make(chan struct{}),
		exited:  make(chan struct{}),
		pending: map[string]pending{},
	}
	c.conn = sdk.NewClientSideConnection(c, inWrite, outRead)
	// Protocol diagnostics may carry conversation content: keep them out of logs.
	c.conn.SetLogger(slog.New(slog.DiscardHandler))
	go c.wait(inWrite, outRead)
	return c, nil
}

// handshake declares no fs or terminal capability: the agent uses its own tools.
func (c *conversation) handshake(ctx context.Context, cfg drivers.ConversationConfig) error {
	init, err := c.conn.Initialize(ctx, sdk.InitializeRequest{ProtocolVersion: sdk.ProtocolVersionNumber})
	if err != nil {
		return err
	}
	var modes *sdk.SessionModeState
	if cfg.ResumeID != "" && init.AgentCapabilities.SessionCapabilities.Resume != nil {
		res, err := c.conn.ResumeSession(ctx, sdk.ResumeSessionRequest{
			SessionId: sdk.SessionId(cfg.ResumeID), Cwd: cfg.Dir, McpServers: []sdk.McpServer{},
		})
		// A conversation the agent no longer has is replaced by a new one.
		if err == nil {
			c.id, c.resumed, modes = sdk.SessionId(cfg.ResumeID), true, res.Modes
		}
	}
	if !c.resumed {
		res, err := c.conn.NewSession(ctx, sdk.NewSessionRequest{Cwd: cfg.Dir, McpServers: []sdk.McpServer{}})
		if err != nil {
			return err
		}
		c.id, modes = res.SessionId, res.Modes
	}
	return c.askBeforeActing(ctx, modes)
}

// askBeforeActing puts the agent in the mode that asks for permission: its own
// default may approve by itself (specs/regras-de-negocio.md, rule 9).
func (c *conversation) askBeforeActing(ctx context.Context, modes *sdk.SessionModeState) error {
	if modes == nil || modes.CurrentModeId == askMode {
		return nil
	}
	for _, m := range modes.AvailableModes {
		if m.Id == askMode {
			_, err := c.conn.SetSessionMode(ctx, sdk.SetSessionModeRequest{SessionId: c.id, ModeId: askMode})
			return err
		}
	}
	return errors.New("the agent offers no mode that asks for permission")
}
