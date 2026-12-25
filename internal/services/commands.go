package services

import (
	"context"
	"regexp"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// listTimeout limits the wait for the agent to publish its commands.
const listTimeout = 3 * time.Second

var mention = regexp.MustCompile(`(^|\s)@([\w:.-]+)`)

// Commands returns the skills and commands of the session's agent: the running
// one, which knows the project's, or else what a new one offers anywhere.
func (s *Sessions) Commands(agentID, sessionID string) ([]core.Command, error) {
	if conv := s.openConv(agentID, sessionID); conv != nil {
		return commandsOf(conv), nil
	}
	p, err := s.probe(agentID)
	return p.commands(), err
}

func commandsOf(conv drivers.Conversation) []core.Command {
	return commandsOfCtx(context.Background(), conv)
}

func commandsOfCtx(parent context.Context, conv drivers.Conversation) []core.Command {
	ctx, cancel := context.WithTimeout(parent, listTimeout)
	defer cancel()
	return conv.Commands(ctx)
}

// expand writes each @name the way the agent takes it. Other @ words are kept.
func expand(text string, conv drivers.Conversation) string {
	return expandWith(context.Background(), text, conv, nil)
}

// expandWith is like expand, but cancels with ctx and remembers when a
// conversation does not publish commands so later messages do not wait 3s.
func expandWith(ctx context.Context, text string, conv drivers.Conversation, timedOut *bool) string {
	if !mention.MatchString(text) {
		return text
	}
	if timedOut != nil && *timedOut {
		return text
	}
	cctx, cancel := context.WithTimeout(ctx, listTimeout)
	defer cancel()
	list := conv.Commands(cctx)
	if len(list) == 0 && cctx.Err() == context.DeadlineExceeded && timedOut != nil {
		*timedOut = true
		return text
	}
	calls := map[string]string{}
	for _, c := range list {
		calls[c.Name] = c.Call
	}
	return mention.ReplaceAllStringFunc(text, func(found string) string {
		m := mention.FindStringSubmatch(found)
		if call, ok := calls[m[2]]; ok {
			return m[1] + call
		}
		return found
	})
}
