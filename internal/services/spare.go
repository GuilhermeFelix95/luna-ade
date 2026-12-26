package services

import (
	"context"
	"os"
	"path/filepath"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// A spare is an agent opened before it is needed, so that the first message
// does not wait for it. Nothing about it is shown or stored until a message
// takes it over.

// restAfter is how long an agent that can resume its conversation is kept
// without anything to do; restLong, one that cannot.
const (
	restAfter = 2 * time.Minute
	restLong  = 10 * time.Minute
)

// newScreen is the one spare of the "new session" screen; the others are kept
// under their session's id.
const newScreen = ""

// spareFor is what a spare was opened with: it serves only a message that
// would open the same.
type spareFor struct {
	agent, project, dir, resume string // dir "" waits for the copy's folder
	allowAll                    bool
	hasPlugins                  bool
	sysPrompt                   string
}

type spare struct {
	want           spareFor
	cancel         context.CancelFunc
	later          chan string
	claimed        chan struct{} // closed by whoever takes it over
	done           chan struct{} // closed when conv and err are set
	conv           drivers.Conversation
	err            error
	pluginToken    string // spare MCP token to bind when claimed (newScreen only)
	restored       bool
	restoredModel  string
	restoredEffort string
}

// buildConversationConfig constructs the ConversationConfig shared by both
// normal opening (openAgent) and pre-opening (keep). When sessionID is empty
// (a new-session spare), a temporary plugin MCP token is minted and returned so
// it can be bound to the real session ID once claimed.
func (s *Sessions) buildConversationConfig(ctx context.Context, sessionID, agentID, dir, resumeID string, allowAll bool, browser, question string, planAuto bool) (drivers.ConversationConfig, string) {
	sysPrompt, _ := s.promptSystemForSessions()
	var pluginTools, pluginToken string
	if s.Plugins != nil {
		sysPrompt = s.Plugins.RunPromptHooks(ctx, "system", sessionID, agentID, sysPrompt)
		if sessionID != "" {
			pluginTools = s.Plugins.MCPURL(sessionID)
		} else {
			pluginToken, pluginTools = s.Plugins.MCPSpareURL()
		}
	}
	var attachDir string
	if sessionID != "" {
		attachDir = filepath.Join(s.ImageDir, sessionID)
	}
	return drivers.ConversationConfig{
		SessionID:         sessionID,
		AttachmentDir:     attachDir,
		Dir:               dir,
		ResumeID:          resumeID,
		AllowAll:          allowAll,
		Browser:           browser,
		Question:          question,
		PluginTools:       pluginTools,
		PlanAutoImplement: planAuto,
		SystemPrompt:      sysPrompt,
	}, pluginToken
}

func (s *Sessions) spareEnv(ctx context.Context, sessionID, agentID string) (hasPlugins bool, sysPrompt string) {
	sysPrompt, _ = s.promptSystemForSessions()
	if s.Plugins != nil {
		sysPrompt = s.Plugins.RunPromptHooks(ctx, "system", sessionID, agentID, sysPrompt)
		hasPlugins = !s.Plugins.safe && len(s.Plugins.Tools()) > 0
	}
	return hasPlugins, sysPrompt
}

// Wake opens the session's agent behind a conversation the user is looking at.
func (s *Sessions) Wake(id string) error {
	v, p, err := s.load(id)
	if err != nil || !s.isChatAgent(v.AgentID) || v.AgentID == core.AgentLuna {
		return err
	}
	c := s.chat(id)
	c.mu.Lock()
	running := c.opening != nil || c.busy || len(c.queue) > 0 || (c.conv != nil && !c.stale)
	c.mu.Unlock()
	// A browser is opened, and a copy prepared, only when a message asks.
	browser, err := s.BrowserOn(id)
	if err != nil {
		return err
	}
	question, err := s.QuestionOn(id)
	if err != nil {
		return err
	}
	due, err := s.store.Setting(prepDue + id)
	if err != nil || running || browser || question || due != "" || !isDir(v.Worktree) {
		return err
	}
	ref, err := s.store.AgentRef(id)
	if err != nil {
		return err
	}
	hasPlugins, sysPrompt := s.spareEnv(s.ctx, id, v.AgentID)
	want := spareFor{agent: v.AgentID, project: p.ID, dir: v.Worktree, resume: ref, allowAll: v.AllowAll, hasPlugins: hasPlugins, sysPrompt: sysPrompt}
	// A session just made takes the new screen's spare with its first message.
	if ref == "" && s.waiting(newScreen, s.asNew(v)) {
		return nil
	}
	s.keep(id, want)
	return nil
}

// asNew is what the new screen's spare was opened with for a session like v.
func (s *Sessions) asNew(v core.Session) spareFor {
	hasPlugins, sysPrompt := s.spareEnv(s.ctx, "", v.AgentID)
	want := spareFor{agent: v.AgentID, project: v.ProjectID, dir: v.Worktree, allowAll: v.AllowAll, hasPlugins: hasPlugins, sysPrompt: sysPrompt}
	if v.Branch != "" {
		want.dir = "" // the copy did not exist yet
	}
	return want
}

// waiting says the slot holds a spare that serves.
func (s *Sessions) waiting(slot string, want spareFor) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	sp := s.spares[slot]
	return sp != nil && sp.want == want
}

// WakeNew opens the agent of a session that does not exist yet. With a copy,
// only its program starts: the folder comes with the first message.
func (s *Sessions) WakeNew(projectID, agentID string, allowAll, isolate bool) error {
	if projectID == "" || !s.isChatAgent(agentID) || agentID == core.AgentLuna {
		return nil
	}
	p, err := s.store.Project(projectID)
	if err != nil || !isDir(p.Path) {
		return err
	}
	if !isolate && s.Plugins != nil && s.Plugins.Enabled(BuiltinWorktreePluginID) {
		if _, err := isolable(p.Path); err == nil {
			isolate = true
		}
	}
	hasPlugins, sysPrompt := s.spareEnv(s.ctx, "", agentID)
	want := spareFor{agent: agentID, project: p.ID, dir: p.Path, allowAll: allowAll, hasPlugins: hasPlugins, sysPrompt: sysPrompt}
	if isolate {
		want.dir = ""
	}
	s.keep(newScreen, want)
	return nil
}

func isDir(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}

// keep opens a spare in the slot, unless the one there already serves.
func (s *Sessions) keep(slot string, want spareFor) {
	driver := s.chatDriver(want.agent)
	if driver == nil {
		return
	}
	cfg, pluginToken := s.buildConversationConfig(s.ctx, slot, want.agent, want.dir, want.resume, want.allowAll, "", "", false)
	var p core.Project
	if want.dir == "" {
		var err error
		if p, err = s.store.Project(want.project); err != nil {
			if pluginToken != "" && s.Plugins != nil {
				s.Plugins.DropMCPToken(pluginToken)
			}
			return
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	old := s.spares[slot]
	if s.ctx.Err() != nil || (old != nil && old.want == want) {
		if pluginToken != "" && s.Plugins != nil {
			s.Plugins.DropMCPToken(pluginToken)
		}
		return
	}
	ctx, cancel := context.WithCancel(s.ctx)
	sp := &spare{want: want, cancel: cancel, later: make(chan string, 1),
		claimed: make(chan struct{}), done: make(chan struct{}), pluginToken: pluginToken}
	if want.dir == "" {
		cfg.Dir, cfg.Later = p.Path, sp.later
	}
	s.spares[slot] = sp
	if old != nil {
		old.cancel() // its own goroutine ends it
	}
	after := s.spareRest
	s.background.Go(func() { s.hold(ctx, slot, sp, driver, cfg, after) })
}

// hold opens the spare and ends it if nobody takes it over.
func (s *Sessions) hold(ctx context.Context, slot string, sp *spare, driver drivers.Converser, cfg drivers.ConversationConfig, after time.Duration) {
	rest := time.NewTimer(after)
	defer rest.Stop()
	// Bound the opening wait too (e.g. WakeNew with isolate=true waiting on cfg.Later).
	opened := make(chan struct{})
	go func() {
		select {
		case <-sp.claimed:
		case <-opened:
		case <-ctx.Done():
		case <-rest.C:
			sp.cancel()
		}
	}()
	sp.conv, sp.err = driver.Open(ctx, cfg)
	if sp.err == nil && cfg.Later == nil && ctx.Err() == nil {
		rctx, rcancel := context.WithTimeout(ctx, setTimeout)
		model := s.remembered(sp.want.agent, core.KindModel)
		effort := s.remembered(sp.want.agent, core.KindEffort)
		s.restore(rctx, sp.want.agent, sp.conv)
		rcancel()
		sp.restored, sp.restoredModel, sp.restoredEffort = true, model, effort
	}
	close(opened)
	close(sp.done)
	select {
	case <-sp.claimed:
		return
	case <-ctx.Done():
	case <-rest.C:
	}
	s.mu.Lock()
	select {
	case <-sp.claimed: // taken over just now
		s.mu.Unlock()
		return
	default:
	}
	if s.spares[slot] == sp {
		delete(s.spares, slot)
	}
	s.mu.Unlock()
	sp.cancel()
	if sp.pluginToken != "" && s.Plugins != nil {
		s.Plugins.DropMCPToken(sp.pluginToken)
	}
	if sp.err == nil {
		_ = sp.conv.Stop()
	}
}

// claim takes the slot's spare if it serves; one that does not is dropped.
func (s *Sessions) claim(slot string, want spareFor) *spare {
	s.mu.Lock()
	defer s.mu.Unlock()
	sp := s.spares[slot]
	if sp == nil || sp.want != want {
		return nil
	}
	delete(s.spares, slot)
	close(sp.claimed)
	return sp
}

// drop ends the slot's spare, if any.
func (s *Sessions) drop(slot string) {
	s.mu.Lock()
	sp := s.spares[slot]
	delete(s.spares, slot)
	s.mu.Unlock()
	if sp != nil {
		sp.cancel()
	}
}

// spareConversation is the agent already opened for what this session needs, or
// nil: then it is opened as usual, which also reports what went wrong.
func (s *Sessions) spareConversation(ctx context.Context, v core.Session, ref, browser, question string) (drivers.Conversation, bool) {
	if browser != "" || question != "" {
		s.drop(v.ID)
		return nil, false
	}
	hasPlugins, sysPrompt := s.spareEnv(ctx, v.ID, v.AgentID)
	want := spareFor{agent: v.AgentID, project: v.ProjectID, dir: v.Worktree, resume: ref, allowAll: v.AllowAll, hasPlugins: hasPlugins, sysPrompt: sysPrompt}
	sp := s.claim(v.ID, want)
	if sp == nil && ref == "" {
		sp = s.claim(newScreen, s.asNew(v))
	}
	if sp == nil {
		s.drop(v.ID)
		return nil, false
	}
	if sp.pluginToken != "" && s.Plugins != nil {
		s.Plugins.BindMCPToken(sp.pluginToken, v.ID)
	}
	sp.later <- v.Worktree
	select {
	case <-sp.done:
	case <-ctx.Done():
		sp.cancel()
		<-sp.done
	}
	if sp.err != nil {
		if sp.pluginToken != "" && s.Plugins != nil {
			s.Plugins.DropMCPToken(sp.pluginToken)
		}
		return nil, false
	}
	if ctx.Err() != nil {
		if sp.pluginToken != "" && s.Plugins != nil {
			s.Plugins.DropMCPToken(sp.pluginToken)
		}
		_ = sp.conv.Stop()
		return nil, false
	}
	// Reject a spare whose process died while idle.
	if live, ok := sp.conv.(interface{ Alive() bool }); ok && !live.Alive() {
		if sp.pluginToken != "" && s.Plugins != nil {
			s.Plugins.DropMCPToken(sp.pluginToken)
		}
		_ = sp.conv.Stop()
		return nil, false
	}
	preRestored := sp.restored &&
		sp.restoredModel == s.remembered(v.AgentID, core.KindModel) &&
		sp.restoredEffort == s.remembered(v.AgentID, core.KindEffort)
	return sp.conv, preRestored
}
